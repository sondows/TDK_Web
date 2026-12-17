export default function WebtoonImageReplaceButton({ onClick }: { onClick: () => void }) {
  return <button
    aria-label="이미지 변경"
    className="inline-flex size-10 shrink-0 items-center justify-center text-slate-600 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    onClick={onClick}
    title="이미지 변경"
    type="button"
  >
    <svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      <rect height="15" rx="2" width="15" x="3" y="5" />
      <circle cx="8" cy="10" r="1.5" />
      <path d="m4 18 5-5 3 3 2-2 4 4" />
      <path d="M20 2v6m-3-3h6" />
    </svg>
  </button>;
}
