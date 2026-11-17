import type { Metadata } from "next";
import FloorMap from "./FloorMap";

export const metadata: Metadata = { title: "Floor" };

export default function TablesPage() {
  return <FloorMap />;
}
