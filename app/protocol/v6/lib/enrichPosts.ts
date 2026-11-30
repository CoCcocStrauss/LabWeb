import { enrichPostsForDisplay as enrich } from "../../../lib/enrichPosts";
import type { PostItem } from "../../../lib/blockRandomize";
export function enrichPostsForDisplay(posts: PostItem[], _topic: "autodrive") {
  return enrich(posts, "ai");
}
