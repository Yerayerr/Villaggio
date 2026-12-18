/** @type {import('next').NextConfig} */
const nextConfig = {
  // the weekly upload reads Excel files on the server
  serverExternalPackages: ["exceljs", "officecrypto-tool"],
};
export default nextConfig;
