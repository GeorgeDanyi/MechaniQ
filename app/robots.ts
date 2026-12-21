import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/vop", "/dpa", "/ochrana-udaju"],
        disallow: [
          "/dashboard/",
          "/api/",
          "/stav/",
          "/odhlasit/",
          "/pozvanka/",
          "/auth/",
          "/reset-password",
          "/forgot-password",
        ],
      },
    ],
  };
}
