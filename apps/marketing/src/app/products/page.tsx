import type { Metadata } from "next";
import ProductsClient from "./ProductsClient";

export const metadata: Metadata = {
  title: "Thermal Break Aluminium Windows & Sliding Doors",
  description:
    "Explore Alusea's thermal break aluminium windows and minimalist sliding doors, with casement windows, bi-fold doors, aluminium glass doors, curtain walls and louvers custom-made for villas and apartments.",
  alternates: {
    canonical: "/products",
  },
};

export default function ProductsPage() {
  return <ProductsClient />;
}
