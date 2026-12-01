import { redirect } from "next/navigation";

// The dashboard sends signed-out users to /login.
export default function Home() {
  redirect("/dashboard");
}
