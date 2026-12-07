import type { Metadata } from "next";
import Hero from "@/components/sections/Hero";

export const metadata: Metadata = {
  // The site template adds " | Alusea" to other pages; the home page sets its whole title so the brand appears once.
  title: { absolute: "Premium Aluminium Windows & Doors | Alusea" },
  description: "Alusea designs, fabricates and installs premium aluminium windows and doors, minimalist sliding doors, thermal break systems and glass facades for villas, apartments and commercial buildings.",
  alternates: {
    canonical: "/",
  },
};
import AboutSection from "@/components/sections/AboutSection";
import SpacesSection from "@/components/sections/SpacesSection";
import ProcessSection from "@/components/sections/ProcessSection";
import ServicesSection from "@/components/sections/ServicesSection";
import WhyWorkWithUs from "@/components/sections/WhyWorkWithUs";
import ProductShowcase from "@/components/sections/ProductShowcase";
// import ProjectGallery from "@/components/sections/ProjectGallery";
import Testimonials from "@/components/sections/Testimonials";
import ContactCTA from "@/components/sections/ContactCTA";
import StudioCTA from "@/components/sections/StudioCTA";

export default function Home() {
  return (
    <div className="min-h-screen">

      <Hero />
      <SpacesSection />
      <AboutSection />
      <ProcessSection />
      <WhyWorkWithUs />
      <ServicesSection />
      <ProductShowcase />
      {/* <ProjectGallery /> */}
      <Testimonials />
      <ContactCTA />
      <StudioCTA />
    </div>
  );
}
