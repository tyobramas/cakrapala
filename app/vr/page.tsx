import type { Metadata } from "next";
import VrHubClient from "@/components/vr/VrHubClient";

export const metadata: Metadata = {
  title: "Bumantara VR — WebXR Spatial Observatory",
  description:
    "Launch Bumantara 360° Sky Map Planetarium and 3D Solar System Orrery in stereoscopic WebXR VR on Meta Quest.",
};

export default function VrHubPage() {
  return <VrHubClient />;
}
