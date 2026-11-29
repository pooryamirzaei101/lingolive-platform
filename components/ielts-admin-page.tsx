import {desc} from 'drizzle-orm';
import {getDb} from '@/db';
import {ieltsSpeakingExamples,contentAccess} from '@/db/schema';
import {isAdmin} from '@/lib/admin';
import {getVideoCategories} from '@/lib/video-categories';
import {ieltsFolders,ieltsTitle} from '@/lib/ielts-library';
import {IeltsFolderManager} from '@/components/ielts-folder-manager';
import {IeltsModuleCreate,IeltsModuleEditor} from '@/components/ielts-module-admin';

type StudioTab='create'|'library';

export async function IeltsAdminPage({searchParams}:{searchParams?:Promise<{tab?:string}>}={}){
 if(!await isAdmin())return <section className="section shell"><h1>Administration</h1><p>This area is available only to the administrator.</p></section>;
 const params=await searchParams;
 const tab:StudioTab=params?.tab==='library'?'library':'create';
 try{
  const [all,rows,access]=await Promise.all([getVideoCategories('ielts'),getDb().select().from(ieltsSpeakingExamples).orderBy(desc(ieltsSpeakingExamples.createdAt)).all(),getDb().select().from(contentAccess).all()]);
  const folders=ieltsFolders(all,'video'),ids=new Set(folders.map(c=>c.id)),examples=rows.filter(row=>row.kind==='speaking_video');
  const editorFolders=[...folders,...all.filter(c=>examples.some(e=>e.category===c.id)&&!ids.has(c.id))];
  const drafts=examples.filter(example=>example.status==='draft').length,published=examples.filter(example=>example.status==='published').length;
  return <section className="section shell admin-page unified-media-studio">
   <a className="folder-back" href="/administration">← Administration</a>
   <div className="media-studio-heading"><div><span className="section-eyebrow">IELTS VIDEO SPEAKING · ADMINISTRATION</span><h1>{ieltsTitle('video')}</h1><p>Create an IELTS video lesson with the same source-to-publish workflow as All-Section Media Studio.</p></div><a className="button secondary" href="/administration/media-apis">API connections</a></div>
   <nav className="media-studio-tabs" aria-label="IELTS video speaking views">
    <a className={tab==='create'?'active':''} aria-current={tab==='create'?'page':undefined} href="/administration/ielts-video-speaking?tab=create"><span>1</span><strong>Create lesson</strong><small>Source, transcript, translations and draft</small></a>
    <a className={tab==='library'?'active':''} aria-current={tab==='library'?'page':undefined} href="/administration/ielts-video-speaking?tab=library"><span>2</span><strong>Media library</strong><small>Review, edit, publish and reuse lessons</small></a>
   </nav>
   {tab==='create'?<div className="media-create-layout"><main className="detail-panel media-create-panel"><div className="media-panel-heading"><span className="media-step">CREATE LESSON</span><h2>Build an IELTS speaking lesson</h2><p>Save a draft first. You can then review and edit every English and translated sentence before publishing.</p></div><IeltsFolderManager categories={folders} mode="video"/><IeltsModuleCreate categories={folders} kind="speaking_video"/></main><aside className="media-workflow-card"><span className="section-eyebrow">WORKFLOW</span><h2>From video to practice</h2><ol><li><strong>Choose & organise</strong><span>Choose YouTube or host video, then select a folder and subfolder.</span></li><li><strong>Prepare language</strong><span>Add English timestamps, Persian and other language translations.</span></li><li><strong>Review & publish</strong><span>Create the draft, edit sentence boxes, then publish the lesson.</span></li></ol><a className="button secondary" href="/administration/ielts-video-speaking?tab=library">Open media library</a></aside></div>:<div className="media-library-view"><div className="media-library-stats" aria-label="IELTS library summary"><article><span>All lessons</span><strong>{examples.length}</strong></article><article><span>Drafts</span><strong>{drafts}</strong></article><article><span>Published</span><strong>{published}</strong></article><article><span>Folders</span><strong>{folders.length}</strong></article></div><div className="media-library-list">{examples.map(example=><article className="media-library-item" key={example.id}><div className="media-library-details"><IeltsModuleEditor example={example} categories={editorFolders} free={!!access.find(a=>a.id===`ielts:${example.id}`)?.free}/></div></article>)}{!examples.length&&<div className="media-empty-library"><h2>No IELTS video lessons yet</h2><p>Create your first draft, then return here to review and publish it.</p><a className="button primary" href="/administration/ielts-video-speaking?tab=create">Create lesson</a></div>}</div></div>}
  </section>
 }catch{return <section className="section shell"><h1>{ieltsTitle('video')}</h1><p className="notice">The IELTS lesson database is unavailable. Please try again later.</p></section>}
}
