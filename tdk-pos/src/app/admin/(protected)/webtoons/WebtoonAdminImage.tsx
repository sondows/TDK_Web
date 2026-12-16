"use client";
/* eslint-disable @next/next/no-img-element -- private image requests must carry the administrator's cookies. */
import { useState } from "react";

export default function WebtoonAdminImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [failure, setFailure] = useState("");
  if (failure) return <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">이미지를 표시하지 못했습니다. {failure} ({src})</p>;
  return <img alt={alt} className={className} src={src} onError={() => {
    void fetch(src, { cache: "no-store" }).then(response => setFailure(response.ok ? `HTTP ${response.status}, 이미지 해석 실패` : `HTTP ${response.status}`)).catch(() => setFailure("서버 연결 실패"));
  }} />;
}
