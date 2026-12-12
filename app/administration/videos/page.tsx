import { AdminSamples } from "@/components/admin-samples";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { videoLessons } from "@/db/schema";
import { isAdmin } from "@/lib/admin";
import { getVideoCategories } from "@/lib/video-categories";
import { CategoryManager, VideoStudio, VideoUpload } from "@/components/video-admin";
export const dynamic="force-dynamic";
export default async function VideoAdministration(){
  if(!await isAdmin())return <section className="section shell"><h1>Administration</h1><p><a className="button secondary" href="/administration/media">Add YouTube or uploaded media to this section</a></p><p>This area is available only to the site administrator.</p><a href="/">Go home</a></section>;
  try{const [categories,lessons]=await Promise.all([getVideoCategories("video"),getDb().select().from(videoLessons).where(eq(videoLessons.contentKind,"video")).orderBy(desc(videoLessons.createdAt)).all()]);return <section className="section shell admin-page video-studio"><a href="/administration" className="folder-back">← Administration</a><span className="section-eyebrow">ADMINISTRATION</span><h1>Video & News studio</h1><p>Choose a folder, add a hosted video or YouTube URL, prepare its transcript and translation, then review the draft before publishing.</p><div className="admin-actions"><a className="button secondary" href="/administration/media-apis">Transcription & translation API settings</a><a className="button secondary" href="#add-content">Create video draft</a></div><CategoryManager categories={categories} section="video"/><CategoryManager categories={categories} section="video" rootId="news"/><div className="detail-grid"><div className="detail-panel"><VideoStudio lessons={lessons} categories={categories}/></div><aside className="detail-panel" id="add-content"><h2>Add a video</h2><VideoUpload categories={categories} initialSection="video" lockedSection/></aside></div><AdminSamples section="video"/></section>}catch{return <section className="section shell"><h1>Video & News studio</h1><p><a className="button secondary" href="/administration/media">Add YouTube or uploaded media to this section</a></p><p className="notice">The video database is temporarily unavailable. Please try again later.</p></section>}
}
