import { notFound } from "next/navigation";
import { DirectoryReview } from "@/features/entry/users/DirectoryReview";
export const dynamic="force-dynamic";
// The owner-only Console layout remains in force. The review route is not
// accessible on production, and its fixtures never call database mutations.
export default function DirectoryReviewPage(){
  if(process.env.VERCEL_ENV!=="preview" && !(process.env.NODE_ENV==="development" && process.env.ENTRY_DIRECTORY_LIFECYCLE_LAB==="1")) notFound();
  return <DirectoryReview/>;
}
