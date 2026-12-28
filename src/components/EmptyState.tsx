import { motion } from "framer-motion";
import { SoulMark } from "./Logo";

export default function EmptyState({ name }: { name: string }) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col items-center justify-center px-5 py-6 text-center sm:py-10">
      {/* floating, glowing logo */}
      <motion.div
        initial={{ opacity: 0, scale: 0.85, filter: "blur(12px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col items-center"
      >
        <div className="relative animate-float">
          <div
            aria-hidden
            className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full animate-halo"
            style={{ background: "radial-gradient(circle, rgba(138,92,246,0.38) 0%, rgba(107,139,255,0.12) 45%, transparent 70%)" }}
          />
          <SoulMark size={110} className="relative h-[76px] w-auto sm:h-[116px]" />
        </div>
        <h1
          className="mt-4 font-display text-[26px] sm:mt-6 font-medium uppercase text-white sm:text-[34px]"
          style={{ letterSpacing: "0.55em", marginRight: "-0.55em", textShadow: "0 0 28px rgba(138,92,246,0.7)" }}
        >
          SOUL
        </h1>
        <p
          className="mt-3 font-display text-[10px] uppercase text-lilac/75 sm:text-[11px]"
          style={{ letterSpacing: "0.34em", marginRight: "-0.34em" }}
        >
          A Calm, Helpful AI
        </p>
        <div
          aria-hidden
          className="mt-4 h-px w-56 sm:w-72"
          style={{ background: "linear-gradient(90deg, transparent, #8A5CF6, #B89BFF, #8A5CF6, transparent)", boxShadow: "0 0 14px 1px rgba(138,92,246,0.8)" }}
        />
      </motion.div>

      <motion.h2
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="text-gradient mt-7 font-display sm:mt-10 text-[22px] font-medium leading-snug sm:text-[28px]"
      >
        What's on your mind{name && name !== "Guest" ? `, ${name}` : ""}?
      </motion.h2>
    </div>
  );
}
