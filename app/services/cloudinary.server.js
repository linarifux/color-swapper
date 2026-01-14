import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function generateRecoloredImage(imageUrl, color, objectName) {
  // --- FIX: SANITIZE PROMPT ---
  // 1. Remove special characters (like "-", ",", emojis)
  // 2. Take only the first 3 words. 
  // Example: "Reusable Water Bottle - Insulated..." becomes "Reusable Water Bottle"
  const simplePrompt = objectName
    .replace(/[^a-zA-Z0-9\s]/g, "") // Remove non-letters/numbers
    .split(/\s+/)                   // Split by spaces
    .slice(0, 3)                    // Take top 3 words
    .join(" ");                     // Join back string

  console.log(`AI Generating: "${simplePrompt}" -> Color: ${color}`);

  // 1. Upload the Shopify image to Cloudinary (required for AI analysis)
  const uploadResult = await cloudinary.uploader.upload(imageUrl, {
    public_id: `shopify_gen_${Date.now()}`,
    overwrite: true,
  });

  // 2. Generate the AI URL using the CLEAN prompt
  const url = cloudinary.url(uploadResult.public_id, {
    effect: `gen_recolor:prompt_${simplePrompt};to-color_${color}`,
    fetch_format: "auto",
    quality: "auto",
  });

  return url;
}