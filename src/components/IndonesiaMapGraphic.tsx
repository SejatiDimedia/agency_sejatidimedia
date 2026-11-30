"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-50m.json";
import { motion, AnimatePresence, useInView, useReducedMotion } from "motion/react";
import { ZoomIn, ZoomOut } from "lucide-react";

interface IndonesiaMapGraphicProps {
  language?: "id" | "en";
  className?: string;
}

const BALIKPAPAN_COORDS: [number, number] = [116.8529, -1.2379];
const KALIMANTAN_CENTER_COORDS: [number, number] = [114.3, -0.4];
const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 260;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = VIEW_HEIGHT / 2;
const ZOOM_SCALE = 2.55;

export function IndonesiaMapGraphic({
  language = "id",
  className = "",
}: IndonesiaMapGraphicProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { margin: "-60px" });
  const shouldReduceMotion = useReducedMotion();

  const [isZoomed, setIsZoomed] = useState(false);
  const [isAutoPlay, setIsAutoPlay] = useState(true);

  // Repeat smooth transition between Indonesia overview <-> Kalimantan (Balikpapan Utara)
  useEffect(() => {
    if (!isInView || !isAutoPlay || shouldReduceMotion) return;

    const delay = isZoomed ? 3600 : 2400;
    const timer = setTimeout(() => {
      setIsZoomed((prev) => !prev);
    }, delay);

    return () => clearTimeout(timer);
  }, [isInView, isAutoPlay, isZoomed, shouldReduceMotion]);

  const { indonesiaPath, balikpapanPoint, kalimantanPoint } = useMemo(() => {
    const topology = worldAtlas as any;
    const countriesGeo = feature(topology, topology.objects.countries) as any;
    const indonesiaFeature = countriesGeo.features.find(
      (f: any) => String(f.id) === "360" || f.properties?.name === "Indonesia"
    );

    if (!indonesiaFeature) {
      return {
        indonesiaPath: "",
        balikpapanPoint: [305, 113] as [number, number],
        kalimantanPoint: [268, 98] as [number, number],
      };
    }

    const projection = geoMercator().fitExtent(
      [
        [16, 18],
        [VIEW_WIDTH - 16, VIEW_HEIGHT - 14],
      ],
      indonesiaFeature
    );

    const pathGenerator = geoPath(projection);
    const d = pathGenerator(indonesiaFeature) || "";
    const projectedBalikpapan = projection(BALIKPAPAN_COORDS) || [305, 113];
    const projectedKalimantan = projection(KALIMANTAN_CENTER_COORDS) || [268, 98];

    return {
      indonesiaPath: d,
      balikpapanPoint: [projectedBalikpapan[0], projectedBalikpapan[1]] as [number, number],
      kalimantanPoint: [projectedKalimantan[0], projectedKalimantan[1]] as [number, number],
    };
  }, []);

  const [bx, by] = balikpapanPoint;
  const [kx, ky] = kalimantanPoint;

  const targetScale = isZoomed ? ZOOM_SCALE : 1;
  const targetX = isZoomed ? CENTER_X - kx * ZOOM_SCALE : 0;
  const targetY = isZoomed ? CENTER_Y - ky * ZOOM_SCALE : 0;

  const transition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.95, ease: [0.22, 1, 0.36, 1] as const };

  const markerLabel = isZoomed ? "Balikpapan" : "Kalimantan Timur";
  const labelWidth = isZoomed ? 94 : 128;

  const handleManualToggle = () => {
    setIsAutoPlay(false);
    setIsZoomed((prev) => !prev);
  };

  return (
    <div
      ref={containerRef}
      className={`rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#2C5098] shrink-0" aria-hidden="true" />
          <span className="text-xs font-sans font-bold text-slate-900 truncate">
            {isZoomed ? "Balikpapan Utara, Kalimantan Timur" : "Balikpapan, Kalimantan Timur"}
          </span>
        </div>

        <button
          type="button"
          onClick={handleManualToggle}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-sans font-semibold bg-slate-100 hover:bg-slate-200/80 text-[#2C5098] transition-colors shrink-0 cursor-pointer"
          aria-pressed={isZoomed}
        >
          {isZoomed ? (
            <>
              <ZoomOut className="w-3 h-3" aria-hidden="true" />
              <span>Indonesia</span>
            </>
          ) : (
            <>
              <ZoomIn className="w-3 h-3" aria-hidden="true" />
              <span>Kalimantan</span>
            </>
          )}
        </button>
      </div>

      <div
        onClick={handleManualToggle}
        className="w-full rounded-xl overflow-hidden cursor-pointer relative bg-slate-50/70"
        title={
          isZoomed
            ? language === "en"
              ? "Click to view full Indonesia map"
              : "Klik untuk melihat peta Indonesia"
            : language === "en"
              ? "Click to focus on Kalimantan & Balikpapan Utara"
              : "Klik untuk fokus ke Kalimantan & Balikpapan Utara"
        }
      >
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          className="w-full h-auto"
          role="img"
          aria-label={
            language === "en"
              ? "Map of Indonesia zooming into Kalimantan and Balikpapan Utara"
              : "Peta Indonesia dengan animasi zoom ke Pulau Kalimantan dan Balikpapan Utara"
          }
        >
          <defs>
            <linearGradient id="sejatiBlueDiscContact" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#4A85D9" />
              <stop offset="55%" stopColor="#2C5098" />
              <stop offset="100%" stopColor="#1E315B" />
            </linearGradient>
            <filter id="mapShadowContact" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#1E315B" floodOpacity="0.16" />
            </filter>
            <filter id="labelShadowContact" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.25" />
            </filter>
          </defs>

          {/* Brand Blue Circular Focal Backdrop */}
          <motion.circle
            cx={CENTER_X}
            cy={CENTER_Y}
            initial={false}
            animate={{ r: isZoomed ? 108 : 102 }}
            transition={transition}
            fill="url(#sejatiBlueDiscContact)"
          />

          {/* Animated Map Camera Group zooming smoothly into Pulau Kalimantan */}
          <motion.g
            initial={false}
            animate={{ x: targetX, y: targetY, scale: targetScale }}
            transition={transition}
            style={{ originX: "0px", originY: "0px" }}
          >
            {/* Real Geographic Indonesia Vector Path */}
            {indonesiaPath && (
              <path
                d={indonesiaPath}
                fill="#FFFFFF"
                stroke="#1E315B"
                strokeOpacity={isZoomed ? 0.24 : 0.18}
                strokeWidth={isZoomed ? 0.45 : 1}
                strokeLinejoin="round"
                filter="url(#mapShadowContact)"
              />
            )}

            {/* Balikpapan / Balikpapan Utara Pin (counter-scaled so pin & label stay sharp) */}
            <g transform={`translate(${bx}, ${by})`}>
              <motion.g
                initial={false}
                animate={{ scale: isZoomed ? 1 / ZOOM_SCALE : 1 }}
                transition={transition}
                style={{ originX: "0px", originY: "0px" }}
              >
                <circle r="16" fill="#2C5098" fillOpacity="0.25">
                  <animate
                    attributeName="r"
                    values="7;18;7"
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.6;0;0.6"
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                </circle>
                <circle r="7" fill="#1E315B" stroke="#FFFFFF" strokeWidth="2.5" />
                <circle r="2.8" fill="#60A5FA" />

                {/* Connector line & Clear Pill Label */}
                <line x1="7" y1="-5" x2="16" y2="-13" stroke="#1E315B" strokeWidth="1.8" />
                <g transform="translate(15, -26)" filter="url(#labelShadowContact)">
                  <motion.rect
                    x="0"
                    y="0"
                    initial={false}
                    animate={{ width: labelWidth }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                    height="24"
                    rx="7"
                    fill="#1E315B"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <AnimatePresence mode="wait">
                    <motion.text
                      key={markerLabel}
                      initial={{ opacity: 0, y: 2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.22 }}
                      x={labelWidth / 2}
                      y="15.5"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
                      letterSpacing="0.01em"
                    >
                      {markerLabel}
                    </motion.text>
                  </AnimatePresence>
                </g>
              </motion.g>
            </g>
          </motion.g>
        </svg>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] font-sans text-slate-500 pt-1 border-t border-slate-100">
        <span>
          {isZoomed
            ? language === "en"
              ? "Kalimantan · Balikpapan Utara (WITA)"
              : "Pulau Kalimantan · Balikpapan Utara (WITA)"
            : language === "en"
              ? "Serving clients across Indonesia remotely & on-site."
              : "Melayani klien di seluruh Indonesia secara remote & on-site."}
        </span>
        <span className="font-mono text-[10.5px] font-semibold text-[#2C5098] shrink-0">
          {isZoomed ? "1.18° S, 116.86° E" : "UTC+8"}
        </span>
      </div>
    </div>
  );
}
