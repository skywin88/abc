import { permanentRedirect } from "next/navigation";

export default function CmsRedirectPage() {
  permanentRedirect("/admin");
}
