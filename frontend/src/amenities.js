import { ArrowUpDown, Baby, Car, Droplets, Dumbbell, FireExtinguisher, Phone, PlugZap, Users } from "lucide-react";

// Names are what gets saved on a listing, so renaming one hides it on older listings.
export const BASIC = [
  { name: "Power Backup", icon: PlugZap, color: "text-amber-500" },
  { name: "Water Supply", icon: Droplets, color: "text-sky-500" },
  { name: "Car Parking", icon: Car, color: "text-teal-500" },
  { name: "Children's Play Area", icon: Baby, color: "text-orange-500" },
  { name: "Club House", icon: Users, color: "text-violet-500" },
  { name: "Fire Fighting Systems", icon: FireExtinguisher, color: "text-rose-500" },
  { name: "Gymnasium", icon: Dumbbell, color: "text-slate-600" },
  { name: "Lift", icon: ArrowUpDown, color: "text-emerald-500" },
  { name: "Intercom", icon: Phone, color: "text-indigo-500" },
];

export const LIFESTYLE = [
  { title: "Entertainment & Socializing", names: ["Amphitheatre", "Lounge", "Community Hall", "Mini Theatre", "Multipurpose Hall"] },
  { title: "Convenience & Security", names: ["CCTV", "Gated Community", "Security Cabin", "Video Door Security", "Wheelchair Accessible"] },
  { title: "Sports & Fitness", names: ["Indoor Games", "Swimming Pool", "Yoga/Meditation Area"] },
  { title: "Eco Friendly", names: ["Rain Water Harvesting", "Sewage Treatment Plant"] },
];
