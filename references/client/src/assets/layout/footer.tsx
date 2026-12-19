import { COMPANY_NAME } from "../Constants";
import "../css/footer.css";

export default function Footer() {
  return (
    <footer className="app-chrome fixed bottom-0 left-0 z-40 w-full shrink-0 border-t border-sky-200/70 backdrop-blur">
      <div className="px-6 py-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <span className="text-sm text-slate-500">
              © 2025 {COMPANY_NAME}. All rights reserved.
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
