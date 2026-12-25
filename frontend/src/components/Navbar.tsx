import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Briefcase, Menu, X, LogOut, Calendar, UserPlus } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BookDemoModal } from "@/components/landing/BookDemoModal";
import { TeamAccessModal } from "@/components/portal/TeamAccessModal";
import { BrandLogo } from "@/components/BrandLogo";

const navLinks = [
  { label: "Platform", href: "/#features" },
  { label: "Capabilities", href: "/#core-capabilities" },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Interview", href: "/interview" },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <>
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border/60 bg-background">
        <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center group" aria-label="Ingenium Home">
            <BrandLogo size="sm" imgClassName="sm:h-8" />
          </Link>

          {/* Clean enterprise flat navigation */}
          <div className="hidden md:flex items-center gap-6">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  className={`text-xs font-medium transition-colors relative py-1.5 ${
                    isActive
                      ? "text-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
                  )}
                </a>
              );
            })}
          </div>

          <div className="hidden md:flex items-center gap-3">
            <ThemeToggle />
            {user ? (
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-muted-foreground max-w-[150px] truncate" title={user.email}>
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => setTeamOpen(true)}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} /> Invite team
                </button>
                <Link to="/interview">
                  <Button variant="default" size="sm" className="h-9 px-4 text-xs font-medium gap-1.5 rounded-lg">
                    <Briefcase className="h-3.5 w-3.5" strokeWidth={1.5} /> New assessment
                  </Button>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} /> Sign out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <Link
                  to="/auth"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  Sign in
                </Link>
                <Link to="/interview">
                  <Button variant="default" size="sm" className="h-9 px-4 text-xs font-medium rounded-lg">
                    Start screening
                  </Button>
                </Link>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <button className="text-muted-foreground p-1" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle Menu">
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
              className="md:hidden border-t border-border/60 bg-background">
              <div className="container mx-auto px-4 py-4 flex flex-col gap-2">
                {navLinks.map((link) => (
                  <a key={link.href} href={link.href} onClick={() => setMobileOpen(false)}
                    className="px-4 py-2.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                    {link.label}
                  </a>
                ))}
                <div className="flex flex-col gap-2 mt-2 pt-2 border-t border-border/40">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMobileOpen(false);
                      setDemoOpen(true);
                    }}
                    className="w-full text-xs font-medium h-9 gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5" strokeWidth={1.5} /> Book a demo
                  </Button>
                  {user ? (
                    <div className="flex flex-col gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full font-medium h-9 text-xs gap-1.5"
                        onClick={() => {
                          setMobileOpen(false);
                          setTeamOpen(true);
                        }}
                      >
                        <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} /> Invite team
                      </Button>
                      <Button variant="destructive" size="sm" className="w-full font-medium h-9" onClick={handleSignOut}>
                        <LogOut className="h-4 w-4 mr-1.5" strokeWidth={1.5} /> Sign out ({user.email})
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Link to="/auth" className="flex-1"><Button variant="outline" size="sm" className="w-full font-medium h-9 text-xs">Sign in</Button></Link>
                      <Link to="/interview" className="flex-1"><Button variant="hero" size="sm" className="w-full font-semibold h-9 text-xs">Start screening</Button></Link>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      {/* Book a Demo Modal */}
      <BookDemoModal open={demoOpen} onOpenChange={setDemoOpen} />

      {/* Portal Team Access & Invite Modal */}
      {user && <TeamAccessModal open={teamOpen} onOpenChange={setTeamOpen} />}
    </>
  );
}

export default Navbar;
