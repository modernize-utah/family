import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Family",
    short_name: "Family",
    description: "Family records, people, and household notes.",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F5F7",
    theme_color: "#0B111D",
    share_target: {
      action: "/api/contacts/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        files: [{ name: "file", accept: ["text/vcard", "text/x-vcard", "text/directory", ".vcf"] }],
      },
    },
    icons: [
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
