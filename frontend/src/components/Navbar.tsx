import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Briefcase, Menu, X, LogOut, Calendar, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BookDemoModal } from "@/components/landing/BookDemoModal";

const navLinks = [
  { label: "Platform", href: "/#features" },
  { label: "Capabilities", href: "/#core-capabilities" },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Interview", href: "/interview" },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <>
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-xl">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <Briefcase className="h-5 w-5 text-primary" />
            </div>
            <div className="flex flex-col">
              <span className="text-base sm:text-lg font-bold tracking-tight text-foreground leading-none">InterviewAI</span>
              <span className="text-[9px] text-muted-foreground font-mono hidden sm:inline">Hiring Intelligence</span>
            </div>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${
                  location.pathname === link.href ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                }`}
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDemoOpen(true)}
              className="text-xs h-8 px-3 border-primary/30 text-foreground hover:bg-primary/10 hover:text-primary gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-primary" /> Book a Demo
            </Button>

            <ThemeToggle />

            {user ? (
              <div className="flex items-center gap-2 bg-secondary/60 border border-border/60 py-1 px-3 rounded-full">
                <span className="text-xs font-medium text-foreground/90 max-w-[120px] truncate" title={user.email}>
                  {user.email}
                </span>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleSignOut}
                  className="h-7 px-2.5 rounded-full text-xs font-semibold shadow-sm hover:opacity-90"
                >
                  <LogOut className="h-3 w-3 mr-1" /> Sign Out
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/auth">
                  <Button variant="ghost" size="sm" className="font-semibold px-3 text-xs h-8">
                    Sign In
                  </Button>
                </Link>
                <Link to="/interview">
                  <Button variant="hero" size="sm" className="font-semibold px-3.5 text-xs h-8 shadow-sm">
                    Start Screening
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
              className="md:hidden border-t border-border/50 bg-background/95 backdrop-blur-xl">
              <div className="container mx-auto px-4 py-4 flex flex-col gap-2">
                {navLinks.map((link) => (
                  <a key={link.href} href={link.href} onClick={() => setMobileOpen(false)}
                    className="px-4 py-2.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                    {link.label}
                  </a>
                ))}
                <div className="flex flex-col gap-2 mt-2 pt-2 border-t border-border/30">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMobileOpen(false);
                      setDemoOpen(true);
                    }}
                    className="w-full text-xs font-semibold h-9 gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5 text-primary" /> Book a Demo
                  </Button>
                  {user ? (
                    <Button variant="destructive" size="sm" className="w-full font-semibold h-9" onClick={handleSignOut}>
                      <LogOut className="h-4 w-4 mr-1.5" /> Sign Out ({user.email})
                    </Button>
                  ) : (
                    <div className="flex gap-2">
                      <Link to="/auth" className="flex-1"><Button variant="outline" size="sm" className="w-full font-semibold h-9 text-xs">Sign In</Button></Link>
                      <Link to="/interview" className="flex-1"><Button variant="hero" size="sm" className="w-full font-semibold h-9 text-xs">Start Screening</Button></Link>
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
    </>
  );
}

export default Navbar;
