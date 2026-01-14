import { useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { generateRecoloredImage } from "../services/cloudinary.server";
import db from "../db.server";

// 1. LOADER: Fetch Real Shopify Products + Saved History
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(
    `#graphql
    query {
      products(first: 10) {
        nodes {
          id
          title
          images(first: 1) {
            nodes {
              url
            }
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

// 2. ACTION: Handles Dynamic AI Generation
export const action = async ({ request }) => {
  await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "generate") {
    const color = formData.get("color");
    const productTitle = formData.get("productTitle");
    const originalImageUrl = formData.get("originalImageUrl");

    const newUrl = await generateRecoloredImage(originalImageUrl, color, productTitle);
    
    // Return the URL immediately. The frontend must handle the loading state.
    return { success: true, url: newUrl, intent: "generate" };
  }

  if (intent === "save") {
    const color = formData.get("color");
    const imageUrl = formData.get("imageUrl");
    const productId = formData.get("productId");

    await db.colorVariant.create({
      data: {
        productId: productId,
        targetColor: color,
        imageUrl: imageUrl,
        variantId: ""
      }
    });
    return { success: true, saved: true, intent: "save" };
  }

  return null;
};

// 3. UI COMPONENT
export default function ColorSwapper() {
  const { shopifyProducts, savedVariants } = useLoaderData();
  const fetcher = useFetcher();
  
  const [selectedProduct, setSelectedProduct] = useState(shopifyProducts[0] || null);
  const [color, setColor] = useState("");
  // Add state to track image loading errors
  const [imageFailed, setImageFailed] = useState(false);

  const isGenerating = fetcher.state === "submitting" && fetcher.formData?.get("intent") === "generate";
  const isSaving = fetcher.state === "submitting" && fetcher.formData?.get("intent") === "save";
  const generatedUrl = fetcher.data?.url;
  const isSavedSuccess = fetcher.data?.saved;

  // Reset error state when a new URL is generated
  if (generatedUrl && imageFailed && fetcher.state === "idle") {
      setImageFailed(false);
  }

  const getProductImage = (product) => {
    return product?.images?.nodes[0]?.url || "";
  };

  return (
    <s-page title="Color Swapper Tool">
      <div className="max-w-4xl mx-auto space-y-8">

        <s-card>
          <div className="p-6 space-y-6">
            <h2 className="text-xl font-bold text-gray-900">1. Select Product</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Choose a product from your store
                </label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-black outline-none"
                  onChange={(e) => {
                    const prod = shopifyProducts.find(p => p.id === e.target.value);
                    setSelectedProduct(prod);
                  }}
                  value={selectedProduct?.id}
                >
                  {shopifyProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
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
                  placeholder="e.g. Matte Black, Neon Pink"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg shadow-sm focus:ring-1 focus:ring-black outline-none"
                />
              </div>
              
              <button
                onClick={() => {
                  setImageFailed(false); // Reset error on new submission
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
                {isGenerating ? "AI is processing..." : "Generate Preview"}
              </button>
            </div>

            {/* UPDATED AI Result Section */}
            {generatedUrl && (
              <div className="mt-8 pt-6 border-t border-gray-100 flex flex-col items-center animate-in fade-in duration-700">
                 <p className="mb-4 text-sm font-bold text-gray-500 uppercase tracking-wider">AI Generated Result</p>
                 
                 {/* Image Container with Error Handling */}
                 <div className="relative w-full max-w-sm rounded-lg shadow-xl overflow-hidden bg-gray-100 min-h-[300px] flex items-center justify-center">
                   {imageFailed ? (
                      <div className="text-center p-6 text-gray-500">
                        <p className="font-medium mb-2">Processing Image...</p>
                        <p className="text-sm">AI generation takes 5-10 seconds.</p>
                        <p className="text-xs mt-4">If it doesn't appear, try generating again.</p>
                      </div>
                   ) : (
                    <img 
                      src={generatedUrl} 
                      alt="AI Result" 
                      // Add onError handler to detect broken image
                      onError={(e) => {
                        e.target.style.display = 'none'; // Hide broken link
                        setImageFailed(true); // Show helper text
                      }}
                      className="w-full h-full object-cover"
                    />
                   )}
                 </div>

                 <div className="mt-6 flex flex-col items-center gap-3">
                    {isSavedSuccess ? (
                       <span className="px-4 py-2 rounded-full bg-green-100 text-green-800 font-medium text-sm">
                         ✓ Saved to database!
                       </span>
                    ) : (
                      <button
                        onClick={() => fetcher.submit({ 
                          intent: "save", 
                          color, 
                          imageUrl: generatedUrl,
                          productId: selectedProduct.id 
                        }, { method: "post" })}
                        disabled={isSaving || imageFailed}
                        className={`px-6 py-2 border font-medium rounded-lg transition-colors ${isSaving || imageFailed ? "bg-gray-50 text-gray-400 border-gray-200" : "bg-white border-gray-300 hover:bg-gray-50"}`}
                      >
                        {isSaving ? "Saving..." : "Save to Database"}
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