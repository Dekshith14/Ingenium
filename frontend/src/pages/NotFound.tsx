import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="mb-8">
        <BrandLogo size="lg" showTagline className="items-center" />
      </div>
      <div className="text-center max-w-md rounded-xl border border-border/60 bg-card p-8 shadow-xs">
        <p className="text-xs font-mono uppercase tracking-wider text-primary mb-2">Error 404</p>
        <h1 className="mb-2 text-2xl font-bold text-foreground">Page Not Found</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link to="/">
          <Button variant="default" size="sm" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Return to Ingenium
          </Button>
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
