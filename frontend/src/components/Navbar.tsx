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
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary transition-colors group-hover:bg-primary/15 group-hover:border-primary/40">
              <Briefcase className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col">
              <span className="text-base font-extrabold tracking-tight text-foreground leading-none">IntelliHire</span>
              <span className="text-[10px] text-muted-foreground/80 font-mono tracking-wider uppercase mt-0.5">Hiring Intelligence</span>
            </div>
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

          <div className="hidden md:flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-muted-foreground/80 max-w-[130px] truncate" title={user.email}>
                  {user.email}
                </span>
                <Link to="/interview">
                  <Button variant="default" size="default" className="h-9 px-4 text-xs font-semibold gap-2 shadow-sm rounded-lg">
                    <Briefcase className="h-4 w-4" /> New Assessment
                  </Button>
                </Link>
                <Button variant="ghost" size="sm" onClick={handleSignOut} className="h-8 text-xs text-muted-foreground hover:text-destructive">
                  <LogOut className="h-3.5 w-3.5 mr-1" /> Sign Out
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs font-medium border-border/70 hover:bg-secondary/60"
                  onClick={() => setDemoOpen(true)}
                >
                  <Calendar className="h-3.5 w-3.5 mr-1.5 text-primary" /> Request Demo
                </Button>
                <Link to="/auth">
                  <Button variant="ghost" size="sm" className="h-8 text-xs font-semibold">
                    Sign In
                  </Button>
                </Link>
                <Link to="/interview">
                  <Button variant="default" size="sm" className="h-8 text-xs font-semibold shadow-xs">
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
