"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

// Save a portrait at public/images/abir.jpg, then set photo to "/images/abir.jpg".
const PROFILE = {
  name: "Nafis Fuad Abir",
  initials: "NA",
  photo: "/images/abir.png",
};

const LINKS = [
  {
    label: "GitHub",
    href: "https://github.com/nfabir2018331087",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.57.1.79-.25.79-.55 0-.27-.01-1-.02-1.96-3.2.7-3.87-1.54-3.87-1.54-.53-1.33-1.29-1.69-1.29-1.69-1.05-.72.08-.7.08-.7 1.17.08 1.78 1.2 1.78 1.2 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.08.78 2.17 0 1.57-.01 2.83-.01 3.22 0 .3.21.66.8.55A10.53 10.53 0 0 0 23.5 12c0-6.35-5.15-11.5-11.5-11.5z" />
      </svg>
    ),
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/nafis-fuad-abir-0299bb204/",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.95v5.66H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/nfabir7/",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
        <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.095 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.026 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.972h-1.513c-1.491 0-1.956.931-1.956 1.887v2.262h3.328l-.532 3.49h-2.796V24C19.612 23.095 24 18.1 24 12.073z" />
      </svg>
    ),
  },
];

export default function AboutUsPage() {
  const router = useRouter();
  const [photoFailed, setPhotoFailed] = useState(false);

  return (
    <div className="flex flex-col gap-6 pb-8 -mx-4 -mt-6">
      <div className="hero-gradient px-6 pt-10 pb-8 rounded-b-3xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/profile")}
            aria-label="Back to profile"
            className="w-8 h-8 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div>
            <h1 className="text-2xl font-bold text-white">About Us</h1>
            <p className="text-sm text-white/75 mt-0.5">Who&apos;s behind Vocabularium</p>
          </div>
        </div>
      </div>

      <div className="px-4 flex flex-col gap-6">
        {/* Profile card */}
        <div className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-surface-alt border border-border text-center">
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-violet-400 via-violet-600 to-indigo-400 flex items-center justify-center text-white text-2xl font-bold shrink-0">
            {PROFILE.photo && !photoFailed ? (
              <Image
                src={PROFILE.photo}
                alt={PROFILE.name}
                width={80}
                height={80}
                className="w-full h-full rounded-full object-cover"
                onError={() => setPhotoFailed(true)}
              />
            ) : PROFILE.initials}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-1">Meet the creator</p>
            <h2 className="text-xl font-semibold">{PROFILE.name}</h2>
            <p className="text-sm text-text-secondary mt-1">
              Have you ever come across an unfamiliar word while reading a book or an article, looked up its meaning, only to forget it the very next day?
              I have. A lot!
              So, I built Vocabularium. Well, more like vibe-coded it.
              It's a personal vocabulary manager that helps you collect new words, practice them, and track your learning progress. And much more!
            </p>
          </div>
          <nav aria-label="Creator social profiles" className="flex flex-wrap justify-center gap-2 mt-1">
            {LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                title={link.label}
                aria-label={`${PROFILE.name} on ${link.label} (opens in a new tab)`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11 px-3 flex items-center justify-center gap-2 rounded-xl bg-surface border border-border text-text-secondary hover:text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors"
              >
                {link.icon}
                <span className="text-xs font-medium">{link.label}</span>
              </a>
            ))}
          </nav>
        </div>

        {/* App info blurb */}
        <div className="p-5 rounded-2xl bg-surface-alt border border-border flex flex-col gap-2">
          <h2 className="text-sm font-semibold">A home for the words you want to remember</h2>
          <p className="text-sm text-text-secondary leading-relaxed">
            A word is easier to remember when you understand it and use it.
            Vocabularium brings your collection, practice, and progress together
            so you can return to what you learn.
          </p>
          <ul className="mt-3 flex flex-col gap-3 text-sm text-text-secondary leading-relaxed">
            <li><span className="font-medium text-text">Collect with context.</span> Save English and Bengali meanings, examples, and tags. Choose Dictionary Lookup or AI Assist when you need a starting point.</li>
            <li><span className="font-medium text-text">Practice your way.</span> Review with four quiz modes or see your vocabulary used in a short AI-generated story.</li>
            <li><span className="font-medium text-text">See your progress.</span> Revisit words that need practice and share discoveries with friends.</li>
          </ul>
        </div>

        <div className="p-5 rounded-2xl bg-surface-alt border border-border">
          <h2 className="text-sm font-semibold">Help shape what comes next</h2>
          <p className="text-sm text-text-secondary leading-relaxed mt-2">
            Found something confusing, spotted an incorrect meaning, or have an idea?
            I&apos;d love to hear what would make Vocabularium more useful to you.
          </p>
          <Link href="/profile/feedback" className="inline-flex items-center gap-2 min-h-11 mt-3 text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            Share feedback <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
