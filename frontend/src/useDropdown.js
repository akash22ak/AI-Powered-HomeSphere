import { useEffect, useRef, useState } from "react";

// Open or closed, for the menus in the top bar. Escape or a click elsewhere closes them.
export default function useDropdown() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => (e.key === "Escape" || (e.type === "mousedown" && !box.current?.contains(e.target))) && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return { open, setOpen, box };
}
