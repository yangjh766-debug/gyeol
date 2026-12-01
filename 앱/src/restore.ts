// 사진 포함 백업(zip) 읽기. 설정의 가져오기가 파일을 통째로 메모리에 올리지 않고 필요한 구간만 읽는다(File.slice). 모양은 backup.ts
import { ReadAt, ZipEntry, zipData, zipIndex } from './zip';
import { BackupDoc, RECS_FILE } from './backup';

// zip 백업 읽기: 기록 문서와 사진 목록(id마다 큰 것과 작은 것의 자리)
export async function readBackupZip(size: number, read: ReadAt): Promise<{ doc: BackupDoc; photos: Map<string, { full?: ZipEntry; thumb?: ZipEntry }> }> {
  const list = await zipIndex(size, read), main = list.find(e => e.name === RECS_FILE);
  if (!main) throw new Error('백업 파일에 기록이 없습니다. 결 앱에서 만든 사진 포함 백업 파일을 선택해 주세요');
  const doc = JSON.parse(new TextDecoder().decode(await zipData(main, read))) as BackupDoc; if (doc?.app !== 'jachwi') throw new Error('결 앱에서 내보낸 파일이 아닙니다');
  const photos = new Map<string, { full?: ZipEntry; thumb?: ZipEntry }>();
  for (const e of list) { const m = e.name.match(/^사진\/([\w-]{1,80})\/(full|thumb)\.jpg$/); if (!m) continue; const x = photos.get(m[1]) || {}; x[m[2] as 'full' | 'thumb'] = e; photos.set(m[1], x); }
  return { doc, photos };
}
