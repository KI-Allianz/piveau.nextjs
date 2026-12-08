"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * Leaflet reads `window`/`document` while its modules load, so the map must
 * never be part of the server render.
 */
const MapComponent = dynamic(() => import("@/components/MapComponent"), {
  ssr: false,
  loading: () => <Skeleton className="h-[400px] w-full rounded-[15px]" />,
});

export default MapComponent;
