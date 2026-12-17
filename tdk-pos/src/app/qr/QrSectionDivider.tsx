export default function QrSectionDivider({ fullWidth = false }: { fullWidth?: boolean }) {
  return <div aria-hidden="true" className={`relative z-[1] h-[15px] bg-[#F4F6F8] ${fullWidth ? "left-1/2 w-screen -translate-x-1/2" : "w-full"}`}>
    <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#C5CDD6]" style={{ boxShadow: "0 2px 6px rgba(0, 0, 0, 0.15)" }} />
    <span className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[#DFE4EA]" />
  </div>;
}
