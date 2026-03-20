import type { Partner } from "../lib/google-sheets";

interface Props {
  partners: Partner[];
}

/**
 * Auto-scrolling partner logo carousel using CSS animations.
 * No JS library needed — pure CSS scroll with duplicated items for seamless loop.
 */
export default function PartnerLogoCarousel({ partners }: Props) {
  if (!partners.length) return null;

  return (
    <div className="overflow-hidden relative">
      <div className="flex animate-scroll gap-12 items-center">
        {/* Duplicate for seamless loop */}
        {[...partners, ...partners].map((p, i) => (
          <a
            key={`${p.name}-${i}`}
            href={p.website || "#"}
            target="_blank"
            rel="noopener"
            className="flex-shrink-0 opacity-70 hover:opacity-100 transition-opacity"
            title={p.name}
          >
            <img
              src={`/images/partners/${p.logo_filename}`}
              alt={p.name}
              className="h-12 w-auto object-contain"
              loading="lazy"
            />
          </a>
        ))}
      </div>

      <style>{`
        @keyframes scroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .animate-scroll {
          animation: scroll 30s linear infinite;
          width: max-content;
        }
        .animate-scroll:hover {
          animation-play-state: paused;
        }
      `}</style>
    </div>
  );
}
