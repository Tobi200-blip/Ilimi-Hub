import { BRAND_NAME } from "@/lib/brand";

// The app mark: an open book with a rising sun. Same artwork as /icons/logo.svg.
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label={BRAND_NAME} className="shrink-0">
      <rect width="512" height="512" rx="112" fill="#0f6b4a" />
      <path d="M256 168c-34-22-80-28-120-18v198c40-10 86-4 120 18 34-22 80-28 120-18V150c-40-10-86-4-120 18z" fill="#fff" />
      <path d="M256 168v198" stroke="#0f6b4a" strokeWidth="14" />
      <circle cx="256" cy="108" r="26" fill="#f5b83d" />
    </svg>
  );
}
