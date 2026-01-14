import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function generateRecoloredImage(imageUrl, color, objectName) {
  // 1. Upload the Shopify image to Cloudinary first (required for AI analysis)
  // We use "upload" so Cloudinary can analyze the pixels for the AI mask.
  const uploadResult = await cloudinary.uploader.upload(imageUrl, {
    public_id: `shopify_generated_${Date.now()}`, // Give it a unique name
    overwrite: true,
  });

  // 2. Generate the AI URL using the uploaded image and the dynamic object name
  // Example prompt: "gen_recolor:prompt_Reusable Water Bottle;to-color_red"
  const url = cloudinary.url(uploadResult.public_id, {
    effect: `gen_recolor:prompt_${objectName};to-color_${color}`,
    fetch_format: "auto",
    quality: "auto",
  });

  return url;
}