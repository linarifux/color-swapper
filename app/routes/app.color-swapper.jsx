import { useState } from "react";
import { json } from "@remix-run/node";
import { useLoaderData, useFetcher } from "@remix-run/react";
import { Page, Layout, Card, TextField, Button, BlockStack, Text } from "@shopify/polaris";
import { generateRecoloredImage } from "../services/cloudinary.server";

export const action = async ({ request }) => {
  const formData = await request.formData();
  const color = formData.get("color");
  
  // 1. In a real app, you would fetch the 'baseImageId' from the product the user selected.
  // For this prototype, we assume we have a white shirt uploaded with public_id "sample_shirt"
  const baseImageId = "sample_shirt"; 

  const newUrl = await generateRecoloredImage(baseImageId, color);

  return json({ success: true, url: newUrl });
};

export default function ColorSwapper() {
  const fetcher = useFetcher();
  const [color, setColor] = useState("");

  return (
    <Page title="Color Swapper Tool">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="500">
              <Text as="h2" variant="headingMd">Generate New Variant</Text>
              
              {/* Tailwind v4 Container */}
              <div className="flex items-end gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="grow">
                  <TextField
                    label="Target Color"
                    value={color}
                    onChange={setColor}
                    autoComplete="off"
                    placeholder="e.g. Navy Blue"
                  />
                </div>
                <div className="shrink-0">
                  <Button 
                    variant="primary" 
                    onClick={() => fetcher.submit({ color }, { method: "post" })}
                    loading={fetcher.state === "submitting"}
                  >
                    Generate AI Preview
                  </Button>
                </div>
              </div>

              {fetcher.data?.url && (
                <div className="mt-6 animate-pulse"> 
                   {/* 'animate-pulse' is a standard Tailwind utility */}
                  <p className="font-bold text-gray-700 mb-2">AI Result:</p>
                  <img 
                    src={fetcher.data.url} 
                    alt="Result" 
                    className="w-full max-w-md rounded-xl shadow-2xl border border-gray-100" 
                  />
                </div>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}