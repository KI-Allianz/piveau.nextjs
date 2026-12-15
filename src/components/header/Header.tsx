"use client";
import { Menu, ShoppingCart } from "lucide-react";
import { useCart } from "@/hooks/useCart";
import CartDrawer from "@/components/cart/CartDrawer";
import Link from "next/link";
import { useLocale } from "@/hooks/useLocale";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { AUTH_DISABLED } from "@/lib/auth-config";
import { NavItemId } from "@/lib/lang/base";
import { fixThemeUrl, useTheme } from "@/hooks/useTheme";
import { getClientTheme } from "@/themes/client";
import HeaderUserSection from "./HeaderUserSection";
import HeaderLink from "./HeaderLink";
import { twMerge } from "tailwind-merge";
import { useResponsiveNav } from "@/hooks/useResponsiveNav";

const navItems = [
  {
    id: NavItemId.DATASETS,
    href: "/dataset",
    external: false,
  },
  {
    id: NavItemId.MODELS,
    href: "/dataset?tab=models",
    external: false,
  },
  {
    id: NavItemId.CATALOGUES,
    href: "/catalogues",
    external: false,
  },
  {
    id: NavItemId.FAVOURITES,
    href: "/favourites",
    external: false,
  },
];

export default function Header() {
  const { locale } = useLocale();
  const theme = useTheme();
  const clientTheme = getClientTheme(theme.id);
  const { cartCount, setIsDrawerOpen } = useCart();

  const {
    isOpen,
    setIsOpen,
    isMobile,
    containerRef,
    leftSectionRef,
    navLinksRef,
    userSectionRef,
  } = useResponsiveNav();

  const mappedNavItems = theme.header.navItems
    .map((i) => ({ ...i, isTheme: true }))
    .concat(navItems.map((i) => ({ ...i, isTheme: false })));

  return (
    <header className="header">
      <div className="pt-4 mx-4 justify-center flex">
        <nav
          className="h-20 flex flex-row gap-2 items-center w-full"
          ref={containerRef}
        >
          <div className="h-20 flex flex-1 items-center justify-between bg-white dark:bg-black rounded-2xl px-6 navbar gap-6">
            <div ref={leftSectionRef} className="flex items-center shrink-0">
              <Link
                className="navbar-brand dark:invert"
                href={fixThemeUrl(`/${locale}`, theme)}
              >
                <clientTheme.components.Logo />
              </Link>
            </div>

            <div
              className={twMerge("items-center h-12", isMobile && "hidden")}
              id="navbarNav"
              ref={navLinksRef}
            >
              <ul className="flex flex-row mt-0">
                {mappedNavItems.map((item, i) => (
                  <HeaderLink item={item} key={`navItem@${i}`} />
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="ml-4 relative flex items-center justify-center p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              title="View DMP Cart"
              aria-label={`View DMP Cart (${cartCount} items)`}
            >
              <ShoppingCart className="w-5 h-5 text-foreground" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold shadow-xs">
                  {cartCount}
                </span>
              )}
            </button>

            <div className="items-center" hidden={!isMobile}>
              <Sheet open={isOpen} onOpenChange={setIsOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="cursor-pointer"
                  >
                    <Menu className="w-6 h-6" />
                    <span className="sr-only">Toggle Menu</span>
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="w-60 justify-between">
                  <div className="flex flex-col items-center">
                    <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                    <div className="mt-8 mb-6">
                      <Link
                        className="dark:invert inline-block px-4"
                        href={fixThemeUrl(`/${locale}`, theme)}
                        onClick={() => setIsOpen(false)}
                      >
                        <clientTheme.components.Logo />
                      </Link>
                    </div>
                    <ul className="flex flex-col gap-4">
                      {mappedNavItems.map((item, i) => (
                        <HeaderLink item={item} key={`sheetNavItem@${i}`} />
                      ))}
                    </ul>
                  </div>

                  <div className="pt-6 pb-4 flex justify-center">
                    <HeaderUserSection />
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>

          {!AUTH_DISABLED && (
            <div
              hidden={isMobile ?? false}
              ref={userSectionRef}
              className="h-20 bg-white dark:bg-black rounded-2xl px-4 navbar"
            >
              <HeaderUserSection />
            </div>
          )}
        </nav>
      </div>
      <CartDrawer />
    </header>
  );
}