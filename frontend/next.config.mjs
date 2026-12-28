const dev = process.env.NODE_ENV === "development";
export default {
  devIndicators: false,
  ...(dev
    ? {
        distDir: process.env.DEV_OUTPUT || ".next",
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: "http://127.0.0.1:8000/api/:path*",
            },
          ];
        },
      }
    : { output: "export", trailingSlash: true }),
  experimental: { cpus: 2 },
};
