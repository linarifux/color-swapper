import { useState, useEffect } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { generateRecoloredImage } from "../services/cloudinary.server";
import db from "../db.server";

// --- 1. SMART IMAGE LOADER ---
function AIImageLoader({ src, alt }) {
  const [status, setStatus] = useState("loading");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setStatus("loading");
    setRetryCount(0);
  }, [src]);

  useEffect(() => {
    if (status === "success" || status === "error") return;
    const img = new Image();
    img.src = src;
    img.onload = () => setStatus("success");
    img.onerror = () => {
      if (retryCount < 20) {
        const timeoutId = setTimeout(() => {
          setRetryCount((prev) => prev + 1);
          img.src = `${src}?retry=${Date.now()}`;
        }, 3000);
        return () => clearTimeout(timeoutId);
      } else {
        setStatus("error");
      }
    };
  }, [src, retryCount, status]);

  if (status === "loading") {
    return (
      <div className="w-full h-64 bg-gray-50 rounded-lg flex flex-col items-center justify-center text-gray-500 animate-pulse border border-gray-200">
        <div className="w-8 h-8 border-4 border-gray-300 border-t-black rounded-full animate-spin mb-3"></div>
        <p className="text-sm font-medium">AI is generating pixels...</p>
        <p className="text-xs text-gray-400">Attempt {retryCount + 1}/20</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="w-full h-64 bg-red-50 rounded-lg flex flex-col items-center justify-center text-red-500 border border-red-100 p-4">
        <p className="font-bold mb-1">Generation Failed</p>
        <p className="text-xs text-center">Cloudinary timed out.</p>
      </div>
    );
  }

  return (
    <img src={src} alt={alt} className="w-full h-auto rounded-lg shadow-xl border border-gray-200 animate-in fade-in duration-500" />
  );
}

// --- 2. LOADER ---
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  // Fetch 'id' of options so we can map the new color to the correct option
  const response = await admin.graphql(
    `#graphql
    query {
      products(first: 10) {
        nodes {
          id
          title
          options {
            id
            name
            position
          }
          variants(first: 1) {
             nodes { price }
          }
          images(first: 1) {
            nodes { url }
          }
        }
      }
    }`
  );
  const responseJson = await response.json();
  const shopifyProducts = responseJson.data.products.nodes;

  const savedVariants = await db.colorVariant.findMany({
    take: 4,
    orderBy: { createdAt: "desc" }
  });

  return { shopifyProducts, savedVariants };
};

// --- 3. ACTION ---
export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  // A. GENERATE IMAGE
  if (intent === "generate") {
    const color = formData.get("color");
    const productTitle = formData.get("productTitle");
    const originalImageUrl = formData.get("originalImageUrl");

    const newUrl = await generateRecoloredImage(originalImageUrl, color, productTitle);
    return { success: true, url: newUrl, intent: "generate" };
  }

  // B. SAVE TO SHOPIFY & DB
  if (intent === "save") {
    const color = formData.get("color");
    const imageUrl = formData.get("imageUrl");
    const productId = formData.get("productId");
    const productPrice = formData.get("productPrice") || "0.00";
    const optionId = formData.get("optionId");

    // 1. Upload Image to Shopify Media Library
    const mediaResponse = await admin.graphql(
      `#graphql
      mutation productCreateMedia($productId: ID!, $media: [CreateMediaInput!]!) {
        productCreateMedia(productId: $productId, media: $media) {
          media {
            id
            status
          }
          mediaUserErrors {
            message
          }
        }
      }`,
      {
        variables: {
          productId: productId,
          media: [{
            originalSource: imageUrl,
            alt: `${color} Variant (AI Generated)`,
            mediaContentType: "IMAGE"
          }]
        }
      }
    );

    const mediaJson = await mediaResponse.json();
    const newMediaId = mediaJson.data.productCreateMedia.media?.[0]?.id;

    if (!newMediaId) {
      console.error("Media Upload Failed:", mediaJson.data.productCreateMedia.mediaUserErrors);
      return { success: false, error: "Failed to upload image" };
    }

    // 2. Create Variant using BULK mutation (FIXED)
    const variantResponse = await admin.graphql(
      `#graphql
      mutation productVariantsBulkCreate($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkCreate(productId: $productId, variants: $variants) {
          productVariants {
            id
            title
          }
          userErrors {
            field
            message
          }
        }
      }`,
      {
        variables: {
          productId: productId,
          variants: [{
            mediaId: newMediaId,
            price: productPrice,
            optionValues: [
              {
                optionId: optionId,
                name: color // <--- FIXED: Changed from 'value' to 'name'
              }
            ]
          }]
        }
      }
    );

    const variantJson = await variantResponse.json();
    const userErrors = variantJson.data.productVariantsBulkCreate.userErrors;

    if (userErrors && userErrors.length > 0) {
      console.error("Variant Error:", userErrors);
    }

    const newVariantId = variantJson.data.productVariantsBulkCreate.productVariants?.[0]?.id || "";

    // 3. Save Record to Database
    await db.colorVariant.create({
      data: {
        productId: productId,
        targetColor: color,
        imageUrl: imageUrl,
        variantId: newVariantId
      }
    });

    return { success: true, saved: true, intent: "save" };
  }

  return null;
};

// --- 4. MAIN COMPONENT ---
export default function ColorSwapper() {
  const { shopifyProducts, savedVariants } = useLoaderData();
  const fetcher = useFetcher();

  const [selectedProduct, setSelectedProduct] = useState(shopifyProducts[0] || null);
  const [color, setColor] = useState("");

  const isGenerating = fetcher.state === "submitting" && fetcher.formData?.get("intent") === "generate";
  const isSaving = fetcher.state === "submitting" && fetcher.formData?.get("intent") === "save";
  const generatedUrl = fetcher.data?.url;
  const isSavedSuccess = fetcher.data?.saved;

  const getProductImage = (product) => product?.images?.nodes[0]?.url || "";
  const getProductPrice = (product) => product?.variants?.nodes[0]?.price || "0.00";
  
  const getOptionId = (product) => {
    // Try to find an option named "Color" or "Colour", otherwise fallback to the first option
    const colorOption = product?.options?.find(o => o.name.includes("Color") || o.name.includes("Colour")) || product?.options?.[0];
    return colorOption?.id || "";
  };

  return (
    <s-page title="Color Swapper Tool">
      <div className="max-w-4xl mx-auto space-y-8">

        {/* SECTION 1: Select Product */}
        <s-card>
          <div className="p-6 space-y-6">
            <h2 className="text-xl font-bold text-gray-900">1. Select Product</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Choose a product from your store
                </label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm outline-none"
                  onChange={(e) => {
                    const prod = shopifyProducts.find(p => p.id === e.target.value);
                    setSelectedProduct(prod);
                  }}
                  value={selectedProduct?.id}
                >
                  {shopifyProducts.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </div>

              {selectedProduct && (
                <div className="flex items-start gap-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <img 
                    src={getProductImage(selectedProduct)} 
                    alt={selectedProduct.title} 
                    className="w-20 h-20 object-cover rounded-md bg-white border border-gray-100"
                  />
                  <div>
                    <p className="text-sm font-bold text-gray-900 line-clamp-2">{selectedProduct.title}</p>
                    <p className="text-xs text-gray-500 mt-1">Ready to recolor</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </s-card>

        {/* SECTION 2: Generate & Save */}
        <s-card>
          <div className="p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-6">2. Generate Variant</h2>
            
            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="grow w-full">
                <label className="block text-sm font-medium text-gray-700 mb-1">Target Color</label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="e.g. Matte Black"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg shadow-sm outline-none"
                />
              </div>
              
              <button
                onClick={() => {
                  fetcher.submit({ 
                    intent: "generate", 
                    color, 
                    productTitle: selectedProduct.title, 
                    originalImageUrl: getProductImage(selectedProduct) 
                  }, { method: "post" });
                }}
                disabled={isGenerating || !color || !selectedProduct}
                className={`shrink-0 px-6 py-2.5 rounded-lg font-medium text-white shadow-sm transition-all ${isGenerating ? "bg-gray-400 cursor-not-allowed" : "bg-gray-900 hover:bg-gray-800"}`}
              >
                {isGenerating ? "Asking AI..." : "Generate Preview"}
              </button>
            </div>

            {generatedUrl && (
              <div className="mt-8 pt-6 border-t border-gray-100 flex flex-col items-center">
                 <p className="mb-4 text-sm font-bold text-gray-500 uppercase tracking-wider">AI Generated Result</p>
                 
                 <div className="w-full max-w-sm">
                   <AIImageLoader src={generatedUrl} alt="AI Result" />
                 </div>

                 <div className="mt-6 flex flex-col items-center gap-3">
                    {isSavedSuccess ? (
                       <span className="px-4 py-2 rounded-full bg-green-100 text-green-800 font-medium text-sm">
                         ✓ Saved to Shopify Store!
                       </span>
                    ) : (
                      <button
                        onClick={() => fetcher.submit({ 
                          intent: "save", 
                          color, 
                          imageUrl: generatedUrl,
                          productId: selectedProduct.id,
                          productPrice: getProductPrice(selectedProduct),
                          optionId: getOptionId(selectedProduct)
                        }, { method: "post" })}
                        disabled={isSaving}
                        className={`px-6 py-2 border font-medium rounded-lg transition-colors ${isSaving ? "bg-gray-50 text-gray-400 border-gray-200" : "bg-white border-gray-300 hover:bg-gray-50"}`}
                      >
                        {isSaving ? "Saving to Shopify..." : "Save as New Variant"}
                      </button>
                    )}
                 </div>
              </div>
            )}
          </div>
        </s-card>

      </div>
    </s-page>
  );
}