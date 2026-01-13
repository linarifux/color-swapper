import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function generateRecoloredImage(publicId, color) {
  // Generates a URL that uses GenAI to swap colors
  const url = cloudinary.url(publicId, {
    effect: `gen_recolor:prompt_clothing;to-color_${color}`,
    fetch_format: "auto",
    quality: "auto",
  });
  return url;
}