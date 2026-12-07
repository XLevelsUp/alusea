import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import PageBanner from "@/components/layout/PageBanner";
import { CONSULTATION_HREF, PHONE_DISPLAY, PHONE_HREF, SHOWROOM_MAP_URL } from "@/lib/site";

// The one page that carries Alusea's Coimbatore wording; every other page stays general so they do not compete for the same local searches.
export const metadata: Metadata = {
  title: "Aluminium Windows & Doors in Coimbatore",
  description: "Alusea makes and installs aluminium windows and doors in Coimbatore: thermal break windows, aluminium sliding doors, glass doors, curtain wall glazing and facades, with a showroom in RS Puram.",
  alternates: { canonical: "/aluminium-windows-doors-coimbatore" },
};

const OFFERINGS = [
  { title: "Aluminium windows in Coimbatore", text: "Casement, sliding, tilt-and-turn, folding and fixed windows, made to measure for each opening and built to keep out dust, rain and heat.", image: "/images/collection/03-casement-window.webp", href: "/products" },
  { title: "Aluminium sliding doors", text: "Minimalist and panoramic sliding doors with slim frames for villas and apartments, opening living rooms to balconies and gardens.", image: "/images/collection/02-panoramic-sliding.webp", href: "/products" },
  { title: "Aluminium glass doors", text: "Pivot entrance doors, hinged doors and glass entrances for homes, offices and showrooms.", image: "/images/collection/01-pivot-glass-entrance.webp", href: "/catalogue" },
  { title: "Facades & curtain wall glazing", text: "Commercial aluminium facades, curtain wall glazing and architectural louvers for apartments, offices and commercial buildings.", image: "/images/collection/05-office-glass-entrance.webp", href: "/services" },
];

const REASONS = [
  { title: "Showroom in RS Puram", text: "See and try our windows and doors at the Alusea Experience Centre before you decide." },
  { title: "Measured on site", text: "Our team visits your site in Coimbatore and measures every opening before fabrication." },
  { title: "Made for the climate", text: "Thermal break frames and the right glass help keep interiors cooler, quieter and free of dust." },
  { title: "One team, start to finish", text: "Consultation, fabrication, installation and after-sales service, all handled by Alusea." },
];

const FAQS = [
  { question: "Where can I see Alusea aluminium windows and doors in Coimbatore?", answer: "At the Alusea Experience Centre, No 178, A Ramachandra Road, RS Puram, Coimbatore 641002, where our systems are on display." },
  { question: "What are the advantages of thermal break aluminium windows in Coimbatore's climate?", answer: "A polyamide barrier inside the frame slows heat passing through the aluminium, which helps reduce indoor cooling costs. Well-sealed frames also keep out dust, moisture and traffic noise." },
  { question: "Do you supply aluminium sliding doors for villas and apartments in Coimbatore?", answer: "Yes. We make minimalist and panoramic aluminium sliding doors with slim sightlines for villas and apartments, and fit them with our own installation team." },
  { question: "Are you a curtain wall glazing supplier and facade contractor in Coimbatore?", answer: "Yes. Alusea designs, fabricates and installs curtain wall glazing, structural glazing and aluminium facades for commercial buildings and apartments." },
  { question: "Do you work outside Coimbatore?", answer: "Yes. We serve customers across Tamil Nadu." },
];

// FAQ structured data: the same questions and answers that are shown on the page.
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
};

export default function CoimbatorePage() {
  return (
    <div className="bg-plate-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <PageBanner crumb="Coimbatore" eyebrow="Coimbatore · Tamil Nadu" title="Aluminium Windows & Doors in Coimbatore">
        <p>Alusea designs, fabricates and installs premium aluminium windows and doors for homes, villas, apartments and commercial buildings in Coimbatore, from our Experience Centre in RS Puram.</p>
      </PageBanner>

      {/* What Alusea makes for Coimbatore projects. */}
      <section className="section">
        <div className="shell">
          <div className="reveal max-w-3xl">
            <p className="eyebrow">What We Make</p>
            <h2 className="h-section mt-5 text-blueberry">Aluminium windows, doors and facades for Coimbatore</h2>
            <p className="lede mt-5 text-berry-bloom">From a single sliding door to a full building facade, every system is made to measure and installed by our own team.</p>
          </div>
          <ul className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {OFFERINGS.map((item) => (
              <li key={item.title} className="reveal">
                <Link href={item.href} className="group block">
                  <span className="swatch-shadow relative block aspect-[4/5] overflow-hidden rounded-card">
                    <Image src={item.image} alt={item.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" className="object-cover transition-transform duration-700 group-hover:scale-105" />
                  </span>
                  <h3 className="h-card mt-5 text-blueberry">{item.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-berry-bloom">{item.text}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Why choose a local team. */}
      <section className="section border-t border-stem-grey/40">
        <div className="shell">
          <div className="reveal max-w-3xl">
            <p className="eyebrow">Why Alusea</p>
            <h2 className="h-section mt-5 text-blueberry">A local aluminium windows and doors team</h2>
          </div>
          <ul className="mt-12 grid border-l border-t border-stem-grey/40 sm:grid-cols-2 lg:grid-cols-4">
            {REASONS.map((reason) => (
              <li key={reason.title} className="reveal border-b border-r border-stem-grey/40 p-7 lg:p-9">
                <h3 className="h-card text-blueberry">{reason.title}</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-berry-bloom">{reason.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Showroom address and contact. */}
      <section className="section border-t border-stem-grey/40">
        <div className="shell grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div className="reveal">
            <p className="eyebrow">Visit Us</p>
            <h2 className="h-section mt-5 text-blueberry">Alusea Experience Centre, RS Puram</h2>
            <address className="lede mt-6 not-italic text-berry-bloom">
              No 178, A Ramachandra Road, RS Puram
              <br />
              Coimbatore, Tamil Nadu 641002
            </address>
            <p className="mt-4 text-berry-bloom">
              Phone: <a href={PHONE_HREF} className="font-semibold text-blueberry underline-offset-4 hover:underline">{PHONE_DISPLAY}</a>
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link href={CONSULTATION_HREF} className="btn btn-primary">Book a Consultation</Link>
              <a href={SHOWROOM_MAP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-outline">Get Directions</a>
            </div>
          </div>
          <div className="reveal swatch-shadow relative aspect-[4/3] overflow-hidden rounded-card">
            <Image src="/images/collection/06-living-room-window-wall.webp" alt="Aluminium window wall in a Coimbatore home" fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover" />
          </div>
        </div>
      </section>

      {/* Frequently asked questions, matching the FAQ structured data above. */}
      <section className="section border-t border-stem-grey/40">
        <div className="shell grid gap-12 lg:grid-cols-12 lg:gap-20">
          <div className="reveal lg:col-span-4">
            <p className="eyebrow">FAQ</p>
            <h2 className="h-section mt-5 text-blueberry">Common questions</h2>
          </div>
          <div className="border-t border-stem-grey/50 lg:col-span-8">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group border-b border-stem-grey/50">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 [&::-webkit-details-marker]:hidden">
                  <span className="font-display text-lg leading-snug text-blueberry md:text-xl">{faq.question}</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 shrink-0 fill-none stroke-berry-bloom transition-transform duration-300 group-open:rotate-180" strokeWidth="1.5">
                    <path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </summary>
                <p className="max-w-2xl pb-6 leading-relaxed text-berry-bloom">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
