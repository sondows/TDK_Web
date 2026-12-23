import type { ReactNode } from "react";

export default function AiSettingsDisclosure({ title, summary, children, status }: {
  title: string;
  summary: ReactNode;
  children: ReactNode;
  status?: ReactNode;
}) {
  return <section className="min-w-0 rounded-xl border border-slate-200">
    <details className="group">
      <summary className="relative block cursor-pointer list-none rounded-xl py-3 pr-10 pl-4 focus-visible:outline-2 focus-visible:outline-blue-700 after:absolute after:top-1/2 after:right-5 after:size-2 after:-translate-y-1/2 after:rotate-45 after:border-b-2 after:border-r-2 after:border-slate-500 after:transition-transform group-open:after:-rotate-[135deg] motion-reduce:after:transition-none [&::-webkit-details-marker]:hidden">
        <h2 className="font-bold">{title}
          <span className="mt-0.5 block break-words text-xs font-normal text-slate-600">{summary}</span>
        </h2>
      </summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
    {status && <div className="px-4 pb-3 text-sm">{status}</div>}
  </section>;
}
