"use client";

import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useTvQrAuthCode } from "@/lib/use-tv-qr-auth-code";
import { getVisibleTvQrAuthCode, shouldDisplayTvQrAuthCode } from "@/lib/tdktv-qr-auth-code-policy";
import { DEFAULT_TV_QR_AUTH_CODE_DISPLAY, type TvQrAuthCodeDisplaySettings } from "@/lib/qr-auth-guide-model";
import { getTvEventAnchorStyle, getTvEventTextStyle } from "@/lib/tdktv-event-rendering";
import { createTvImageLibrary, fetchTvResource, readTvSnapshot, tvImageAssetKey, tvImageCanDisplay, type LocalTvImage } from "@/lib/tdktv-local-playback";
import { prepareTvOfflineShell } from "@/lib/tdktv-offline-shell";

type EventAnimation = "NONE" | "FADE" | "PULSE" | "SLIDE" | "GLOW";
type TvEvent = { eventId: number; eventName: string; message: string; positionX: number; positionY: number; widthPercent: number;
  fontSize: number; fontWeight: number; textColor: string; textAlign: "LEFT" | "CENTER" | "RIGHT"; lineHeight: number;
  backgroundMode: "NONE" | "SOLID" | "TRANSLUCENT"; backgroundColor: string; backgroundOpacity: number;
  borderEnabled: boolean; borderColor: string; borderWidth: number; borderRadius: number; animation: EventAnimation };
type ImageItem = { id: number; durationSeconds: number; url: string; version: string; assetVersion?: string; events: TvEvent[] };
type Timeline = { groupName: string; intervalSeconds: number; cycleIndex: number; nextTransitionAt: number; serverNow: number; transitionEffect: "NONE" | "FADE" | "SLIDE" | "ZOOM" };
type BusinessNotice = { targetCode: string | null; message: string | null; startedAt: string | null } | null;
type Playlist = { code: string; name: string; isActive: boolean; playbackEnabled: boolean; defaultDurationSeconds: number;
  loopEnabled: boolean; fitMode: "CONTAIN" | "COVER"; transitionEffect: "NONE" | "FADE" | "SLIDE" | "ZOOM";
  syncGroup: string | null; timeline: Timeline | null; notice: BusinessNotice; qrAuthCodeDisplay?: TvQrAuthCodeDisplaySettings;
  images: ImageItem[]; version: string; imageVersion: string; playbackVersion: string };
type ReadyPlaylist = Omit<Playlist, "images"> & { images: LocalTvImage<ImageItem>[] };
type Transition = { from: number; to: number; effect: Playlist["transitionEffect"]; groupCycle?: number };

function snapshotVersion(playlist: Playlist) {
  return `${playlist.version}:${playlist.images.map(tvImageAssetKey).join(",")}`;
}

function ImageLayer({ item, fitMode, className = "", onReady, onFailure }: { item: LocalTvImage<ImageItem>; fitMode: "CONTAIN" | "COVER";
  className?: string; onReady?: () => void; onFailure: () => void }) {
  return <div className={`absolute inset-0 overflow-hidden ${className}`}>
    <Image unoptimized fill loading="eager" key={item.src} src={item.src} alt="" draggable={false} onLoad={onReady} onError={onFailure}
      className="absolute inset-0" style={{ objectFit: fitMode === "COVER" ? "cover" : "contain" }} sizes="100vw" />
    {item.events.map(event => <div key={event.eventId} className={`tdktv-event tdktv-event-${event.animation.toLowerCase()}`}
      style={{ ...getTvEventAnchorStyle(event), "--tdktv-event-glow": event.borderEnabled ? event.borderColor : event.textColor } as CSSProperties}>
        <span className="tdktv-event-content" style={getTvEventTextStyle(event)}>{event.message}</span>
      </div>)}
  </div>;
}

export default function TvPlayer({ screenCode }: { screenCode: string }) {
  const isPrimaryDisplay = shouldDisplayTvQrAuthCode(screenCode, false);
  const qrAuthCode = useTvQrAuthCode("/api/tdktv/qr-auth-code", isPrimaryDisplay);
  const [playlist, setPlaylist] = useState<ReadyPlaylist | null>(null);
  const [index, setIndex] = useState(0);
  const [transition, setTransition] = useState<Transition | null>(null);
  const [message, setMessage] = useState("재생 설정을 확인하는 중입니다.");
  const [lastGood, setLastGood] = useState<LocalTvImage<ImageItem> | null>(null);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const failed = useRef(new Set<string>());
  const playback = useRef({ playlist, index, transition, lastGood });
  const serverOffset = useRef(0);
  useEffect(() => {
    playback.current = { playlist, index, transition, lastGood };
  }, [playlist, index, transition, lastGood]);

  useEffect(() => {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const library = createTvImageLibrary();
    let busy = true;
    let onlinePending = false;
    let savedVersion = "";
    const display = (next: ReadyPlaylist) => {
      const previous = playback.current;
      if (next.timeline) {
        const interval = next.timeline.intervalSeconds * 1000;
        const boundary = next.timeline.nextTransitionAt + (next.timeline.transitionEffect === "NONE" ? 800 : 0);
        const elapsed = interval > 0 ? Math.max(0, Math.floor((Date.now() + serverOffset.current - boundary) / interval) + 1) : 0;
        next.timeline = { ...next.timeline, cycleIndex: next.timeline.cycleIndex + elapsed, nextTransitionAt: next.timeline.nextTransitionAt + elapsed * interval };
      }
      const imageChanged = previous.playlist?.imageVersion !== next.imageVersion || previous.playlist.images.length !== next.images.length ||
        next.images.some((item, i) => item.src !== previous.playlist?.images[i]?.src);
      const timelineChanged = next.timeline?.cycleIndex !== previous.playlist?.timeline?.cycleIndex || next.timeline?.nextTransitionAt !== previous.playlist?.timeline?.nextTransitionAt;
      const previousImage = previous.playlist?.images[previous.index];
      const nextIndex = next.timeline && next.images.length ? next.timeline.cycleIndex % next.images.length
        : previousImage ? Math.max(0, next.images.findIndex(item => tvImageAssetKey(item) === tvImageAssetKey(previousImage))) : 0;
      if (next.notice || imageChanged) setTransition(null);
      if (next.version !== previous.playlist?.version || timelineChanged || imageChanged ||
          Boolean(next.notice) !== Boolean(previous.playlist?.notice) || next.isActive !== previous.playlist?.isActive ||
          next.playbackEnabled !== previous.playlist?.playbackEnabled) setPlaylist(next);
      if (imageChanged || (timelineChanged && !previous.transition)) setIndex(nextIndex);
      setMessage("");
    };

    const refresh = async () => {
      if (busy || signal.aborted) return;
      busy = true;
      try {
        const response = await fetchTvResource(`/api/tdktv/${encodeURIComponent(screenCode)}`, signal);
        const next: Playlist = await new Response(response).json();
        if (signal.aborted) return;
        if (next.code !== screenCode || !Array.isArray(next.images)) throw Error("TV 재생 정보를 확인할 수 없습니다.");
        serverOffset.current = next.timeline ? next.timeline.serverNow - Date.now() : 0;
        const previousImages = playback.current.playlist?.images ?? [];
        if (next.notice || !next.isActive || !next.playbackEnabled) {
          display({ ...next, images: previousImages });
          // Persist an explicit stop without downloading images or storing a live notice.
          if (!next.notice) {
            const images = previousImages.map(({ id, url, assetVersion, version, durationSeconds, events }) => ({ id, url, assetVersion, version, durationSeconds, events }));
            const snapshot = { ...next, images };
            const version = snapshotVersion(snapshot);
            if (version !== savedVersion) {
              savedVersion = version;
              await library.save(screenCode, snapshot, serverOffset.current);
            }
          }
          return;
        }
        const images = await library.load(next.images, signal);
        if (signal.aborted) return;
        const current = playback.current;
        const retain = new Set(next.images.map(tvImageAssetKey));
        for (const item of current.playlist?.images ?? []) retain.add(tvImageAssetKey(item));
        if (current.lastGood) retain.add(tvImageAssetKey(current.lastGood));
        library.retain(retain);
        const complete = images.length === next.images.length;
        if (!complete && previousImages.length) {
          // Keep the last playable list and cover its normal playback even during retries.
          const previous = playback.current.playlist;
          if (previous && (previous.notice || !previous.isActive || !previous.playbackEnabled)) {
            display({ ...previous, isActive: next.isActive, playbackEnabled: next.playbackEnabled, notice: null });
          }
          return;
        }
        if (!complete && !images.length) { setMessage("표시할 수 있는 이미지를 기다리는 중입니다."); return; }
        display({ ...next, images });
        const savedImages = complete ? next.images : next.images.filter(item => images.some(ready => ready.id === item.id));
        const snapshot = { ...next, images: savedImages };
        const version = snapshotVersion(snapshot);
        if (version !== savedVersion) {
          savedVersion = version;
          await library.save(screenCode, snapshot, serverOffset.current);
        }
      } catch {
        if (!signal.aborted && !playback.current.playlist) setMessage("재생 정보를 불러오지 못했습니다.");
      } finally {
        busy = false;
        if (onlinePending && !signal.aborted) { onlinePending = false; void refresh(); }
      }
    };
    const reconnect = () => {
      library.retryOnReconnect();
      if (busy) onlinePending = true;
      else void refresh();
      void prepareTvOfflineShell();
    };
    const restore = async () => {
      try {
        const snapshot = await readTvSnapshot<Playlist>(screenCode);
        if (signal.aborted || snapshot?.playlist?.code !== screenCode || !Array.isArray(snapshot.playlist.images) || !Array.isArray(snapshot.assets)) return;
        const images = await library.load(snapshot.playlist.images, signal, new Map(snapshot.assets));
        if (signal.aborted) return;
        if (images.length || !snapshot.playlist.images.length) {
          serverOffset.current = snapshot.offset;
          display({ ...snapshot.playlist, notice: null, images });
          if (images.length === snapshot.playlist.images.length) savedVersion = snapshotVersion(snapshot.playlist);
        }
      } catch { /* A damaged local snapshot should not prevent an online refresh. */ }
      finally {
        busy = false;
        onlinePending = false;
        void refresh();
      }
    };
    void restore();
    void prepareTvOfflineShell();
    const timer = window.setInterval(() => void refresh(), 10_000);
    window.addEventListener("online", reconnect);
    return () => {
      lifetime.abort();
      window.removeEventListener("online", reconnect);
      window.clearInterval(timer);
      library.retain(new Set());
    };
  }, [screenCode]);

  const images = useMemo(() => playlist?.images ?? [], [playlist?.images]);
  const current = images[index];
  const noticeActive = Boolean(playlist?.notice);
  const visibleQrAuthCode = getVisibleTvQrAuthCode(screenCode, noticeActive, qrAuthCode);
  const qrAuthCodeDisplay: TvQrAuthCodeDisplaySettings = playlist?.qrAuthCodeDisplay ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY;
  const playbackConfig = useMemo(() => playlist ? {
    isActive: playlist.isActive, playbackEnabled: playlist.playbackEnabled, loopEnabled: playlist.loopEnabled,
    defaultDurationSeconds: playlist.defaultDurationSeconds, transitionEffect: playlist.transitionEffect,
    images: playlist.images.map(item => ({ src: item.src, durationSeconds: item.durationSeconds })), timeline: playlist.timeline,
  // playbackVersion hashes every timer-driving field, while event-only playlist changes must not reset the image timer.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  } : null, [playlist?.images.length, playlist?.playbackVersion, playlist?.timeline?.groupName, playlist?.timeline?.intervalSeconds,
    playlist?.timeline?.cycleIndex, playlist?.timeline?.nextTransitionAt, playlist?.timeline?.transitionEffect]);
  useEffect(() => {
    if (!playbackConfig || noticeActive) return;
    if (!playbackConfig.isActive || !playbackConfig.playbackEnabled || playbackConfig.images.length < 2 || transition) return;
    let live = true;
    const findTarget = async (start: number, loop: boolean) => {
      const count = playbackConfig.images.length;
      for (let step = 0; step < count && live; step++) {
        if (!loop && start + step >= count) break;
        const to = (start + step) % count;
        if (to === index) continue;
        const { src } = playbackConfig.images[to];
        if (failed.current.has(src)) continue;
        if (await tvImageCanDisplay(src)) return to;
        failed.current.add(src);
      }
      return index;
    };
    if (playbackConfig.timeline) {
      const { cycleIndex, nextTransitionAt, transitionEffect } = playbackConfig.timeline;
      const timeout = window.setTimeout(async () => {
        const to = await findTarget(cycleIndex + 1, true);
        if (!live) return;
        if (transitionEffect === "NONE" || to === index) {
          setIndex(to);
          setPlaylist(current => current?.timeline ? { ...current, timeline: { ...current.timeline, cycleIndex: cycleIndex + 1,
            nextTransitionAt: current.timeline.nextTransitionAt + current.timeline.intervalSeconds * 1000 } } : current);
        }
        else setTransition({ from: index, to, effect: transitionEffect, groupCycle: cycleIndex + 1 });
      }, Math.max(0, nextTransitionAt - (Date.now() + serverOffset.current) + (transitionEffect === "NONE" ? 800 : 0)));
      return () => { live = false; window.clearTimeout(timeout); };
    }
    const timeout = window.setTimeout(async () => {
      const to = await findTarget(index + 1, playbackConfig.loopEnabled);
      if (!live || to === index) return;
      if (playbackConfig.transitionEffect === "NONE") setIndex(to);
      else setTransition({ from: index, to, effect: playbackConfig.transitionEffect });
    }, Math.max(1, playbackConfig.images[index]?.durationSeconds ?? playbackConfig.defaultDurationSeconds) * 1000);
    return () => { live = false; window.clearTimeout(timeout); };
  }, [playbackConfig, index, transition, noticeActive]);

  const timelineIntervalMs = playlist?.timeline?.intervalSeconds ?? null;
  useEffect(() => {
    if (!transition || noticeActive) return;
    const timeout = window.setTimeout(() => {
      setIndex(transition.to);
      if (timelineIntervalMs !== null && transition.groupCycle !== undefined) setPlaylist(current => current?.timeline ? { ...current, timeline: {
        ...current.timeline, cycleIndex: transition.groupCycle!, nextTransitionAt: current.timeline.nextTransitionAt + timelineIntervalMs * 1000,
      } } : current);
      setTransition(null);
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [transition, timelineIntervalMs, noticeActive]);

  const status = !playlist ? message : !playlist.isActive ? "이 TV는 사용 중지 상태입니다." : !playlist.playbackEnabled ? "TV 재생이 중지되어 있습니다." : "재생할 이미지가 없습니다.";
  const noticeTarget = playlist?.notice?.targetCode === screenCode;
  const visibleImage = current?.src === failedSource ? lastGood : current;
  const incoming = transition ? images[transition.to] : null;
  return <main className="fixed inset-0 overflow-hidden" style={{ backgroundColor: noticeActive ? noticeTarget ? "#145B46" : "#E8E8E8" : "#000000" }} aria-label={`${screenCode} 디지털 사이니지`}>
    {noticeActive && noticeTarget && <div className="absolute inset-0 grid place-items-center p-[8%] text-center text-white"><p className="max-h-full w-full overflow-hidden whitespace-pre-wrap break-words text-[clamp(2rem,6vw,5.5rem)] font-bold leading-tight">{playlist?.notice?.message}</p></div>}
    {!noticeActive && playlist && playlist.isActive && playlist.playbackEnabled && visibleImage && <>
      <ImageLayer item={visibleImage} fitMode={playlist.fitMode} className={transition?.effect === "SLIDE" ? "tdktv-slide-out" : ""}
        onReady={() => setLastGood(previous => previous?.src === visibleImage.src ? previous : visibleImage)}
        onFailure={() => { failed.current.add(visibleImage.src); setFailedSource(visibleImage.src); }} />
      {transition && incoming && <ImageLayer item={incoming} fitMode={playlist.fitMode}
        className={`tdktv-transition tdktv-transition-${transition.effect.toLowerCase()}`}
        onFailure={() => { failed.current.add(incoming.src); setTransition(null); }} />}
    </>}
    {!noticeActive && status && (!visibleImage || !playlist?.isActive || !playlist.playbackEnabled) && <div className="absolute inset-0 grid place-items-center bg-neutral-950 text-center text-white"><p>{status}</p></div>}
    {visibleQrAuthCode !== null && <div aria-label={`인증번호 ${visibleQrAuthCode}`} className="pointer-events-none absolute inset-0 z-50 grid place-items-center" role="status">
      <span className="font-black leading-none tabular-nums" style={{ color: qrAuthCodeDisplay.textColor, fontSize: "min(95vh, 54vw)", WebkitTextStroke: `${qrAuthCodeDisplay.outlineWidth}px ${qrAuthCodeDisplay.outlineColor}` }}>{visibleQrAuthCode}</span>
    </div>}
    <style jsx global>{`
      @keyframes tdktv-fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes tdktv-slide { from { transform: translateX(100%); } to { transform: translateX(0); } }
      @keyframes tdktv-zoom { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: scale(1); } }
      @keyframes tdktv-slide-out { to { transform: translateX(-100%); } }
      @keyframes tdktv-event-fade { 0%, 100% { opacity: .72; } 50% { opacity: 1; } }
      @keyframes tdktv-event-pulse { 0%, 100% { transform: translate(-50%, -50%) scale(1); } 50% { transform: translate(-50%, -50%) scale(1.045); } }
      @keyframes tdktv-event-slide { 0%, 100% { transform: translate(-50%, -50%); } 50% { transform: translate(-50%, calc(-50% - 5px)); } }
      @keyframes tdktv-event-glow { 0%, 100% { filter: drop-shadow(0 0 2px var(--tdktv-event-glow)); } 50% { filter: drop-shadow(0 0 12px var(--tdktv-event-glow)); } }
      .tdktv-transition { animation-duration: 800ms; animation-timing-function: ease-in-out; animation-fill-mode: both; }
      .tdktv-transition-fade { animation-name: tdktv-fade; }
      .tdktv-transition-slide { animation-name: tdktv-slide; }
      .tdktv-transition-zoom { animation-name: tdktv-zoom; }
      .tdktv-slide-out { animation: tdktv-slide-out 800ms ease-in-out both; }
      .tdktv-event { position: absolute; }
      .tdktv-event-fade { animation: tdktv-event-fade 2s ease-in-out infinite; }
      .tdktv-event-pulse { animation: tdktv-event-pulse 2s ease-in-out infinite; }
      .tdktv-event-slide { animation: tdktv-event-slide 2s ease-in-out infinite; }
      .tdktv-event-glow { animation: tdktv-event-glow 2s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .tdktv-event, .tdktv-transition, .tdktv-slide-out { animation: none !important; } }
    `}</style>
  </main>;
}
