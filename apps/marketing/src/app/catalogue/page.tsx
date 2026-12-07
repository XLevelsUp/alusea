import { Metadata } from "next";
import { Suspense } from "react";
import CatalogueClient from "./CatalogueClient";
import { createClient } from "@/lib/supabase/server";
import type { ProductRow } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Aluminium Door & Window Catalogue",
  description: "Browse Alusea's aluminium door and window catalogue: sliding, folding, casement and pivot systems, glass partitions and structural glazing, with photos, films and specifications.",
  alternates: { canonical: "/catalogue" },
};

export const revalidate = 0; // Ensure fresh data on requests

export default async function CataloguePage() {
  const supabase = await createClient();
  const { data: products, error } = await supabase
    .from('products')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error("Supabase Error fetching catalogue:", error);
  }

  return (
    <Suspense fallback={
      <div className="min-h-screen bg-plate-white dark:bg-blueberry pt-32 pb-24 px-6 flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-berry-bloom border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 text-berry-bloom font-medium">Loading Alusea Catalogue...</p>
      </div>
    }>
      <CatalogueClient initialProducts={(products || []) as ProductRow[]} />
    </Suspense>
  );
}
