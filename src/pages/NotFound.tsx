import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <h1 className="text-2xl font-extrabold">This page doesn't exist</h1>
        <Button asChild className="mt-5 h-12">
          <Link to="/public/my-shifts">See the schedule</Link>
        </Button>
      </div>
    </div>
  );
}
