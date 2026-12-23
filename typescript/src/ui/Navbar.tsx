"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ExternalLink, Menu, X } from "lucide-react";

export interface NavbarLink {
  label: string;
  href: string;
  external?: boolean;
  // Par défaut le lien est actif dès que le pathname commence par `href`
  // (utile pour des sous-routes comme /pool/stats). Passer `exact: true`
  // pour n'activer le lien que sur une correspondance exacte du pathname
  // (utile quand un autre lien du menu a `href` comme préfixe, ex. "/pool"
  // face à "/pool/stats").
  exact?: boolean;
  // Range le lien dans le menu « Plus de liens » quand la place manque :
  // "mobile" sous 440 px de large, "narrow" sous 380 px seulement.
  // Sans cette option le lien reste toujours dans la barre. Les liens rangés
  // doivent être les derniers, "narrow" avant "mobile".
  collapse?: "mobile" | "narrow";
}

export interface NavbarProps {
  logoSrc: string;
  logoAlt: string;
  homeHref?: string;
  links: NavbarLink[];
}

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

// Nécessite la feuille de style, à importer une fois par l'app hôte :
// import "@chauffagistes/cmn/ui/navbar.css";
//
// Couleurs : contrat de theming (--bg-alt, --border-color, --text-main,
// --text-muted, --accent) défini par l'app hôte. Le fond et la bordure de la
// barre sont surchargeables avec --cmn-nav-bg et --cmn-nav-border.
export function Navbar({ logoSrc, logoAlt, homeHref = "/", links }: Readonly<NavbarProps>) {
  const path = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [previousPath, setPreviousPath] = useState(path);
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Referme le menu à chaque changement de page, y compris via « Précédent ».
  if (path !== previousPath) {
    setPreviousPath(path);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    // Appui ou focus en dehors de la barre : on referme.
    const onOutside = (event: Event) => {
      if (!navRef.current?.contains(event.target as Node)) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [open]);

  const isActive = (link: NavbarLink) =>
    !link.external && (link.exact ? path === link.href : path.startsWith(link.href));

  const collapsed = links.filter(link => link.collapse);
  const hasMobile = collapsed.some(link => link.collapse === "mobile");
  const activeInMenu = collapsed.find(isActive)?.collapse;

  const renderLink = (link: NavbarLink, itemClass?: string) => (
    <li key={link.label} className={itemClass}>
      <Link
        href={link.href}
        target={link.external ? "_blank" : undefined}
        className={cx("cmn-nav__link", isActive(link) && "cmn-nav__link--active")}
        aria-current={path === link.href ? "page" : undefined}
        onClick={() => setOpen(false)}
      >
        {link.label}
        {link.external && <ExternalLink size={12} aria-label="(nouvel onglet)" />}
      </Link>
    </li>
  );

  return (
    <nav ref={navRef} className="cmn-nav" aria-label="Navigation principale">
      <Link href={homeHref} className="cmn-nav__home" onClick={() => setOpen(false)}>
        <Image src={logoSrc} width={36} height={36} alt={logoAlt} />
      </Link>

      <ul className="cmn-nav__links">
        {links
          .filter(link => link.collapse !== "mobile")
          .map(link => renderLink(link, link.collapse && "cmn-nav__wide-only"))}
      </ul>

      {collapsed.length > 0 && (
        <>
          <button
            ref={toggleRef}
            type="button"
            className={cx(
              "cmn-nav__toggle",
              !hasMobile && "cmn-nav__toggle--narrow",
              activeInMenu === "mobile" && "cmn-nav__toggle--active",
              activeInMenu === "narrow" && "cmn-nav__toggle--active-narrow",
            )}
            aria-label="Plus de liens"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>

          <ul
            id={menuId}
            className={cx(
              "cmn-nav__more",
              !hasMobile && "cmn-nav__more--narrow",
              open && "cmn-nav__more--open",
            )}
          >
            {collapsed.map(link =>
              renderLink(link, link.collapse === "narrow" ? "cmn-nav__narrow-only" : undefined),
            )}
          </ul>
        </>
      )}
    </nav>
  );
}
