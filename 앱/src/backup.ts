// 백업 파일의 모양. 설정의 내보내기와 가져오기, 맥의 자동 백업(도구/백업.mjs와 클로드다리.mjs)이 함께 쓴다. node가 바로 불러 쓰므로 형 표시만 쓰고 다른 파일을 불러오지 않는다(zip 읽기는 restore.ts).
// 기록만 든 백업: JSON 하나({ app: 'jachwi', version: 1, settings, kinds, recs }). 사진 포함 백업: zip 하나에 기록.json(같은 모양)과 사진/<사진 id>/full.jpg, thumb.jpg.
// 사진 포함 백업은 압축하지 않은 zip이라 Finder에서 열어 사진을 바로 볼 수 있다. 가져올 때는 기록은 더 최근에 고친 쪽을 남기고, 사진은 이 기기에 없는 것만 넣어 서버로 올린다.

export const RECS_FILE = '기록.json';
export interface BackupDoc { app: 'jachwi'; version: 1; exportedAt: string; settings: unknown; kinds: unknown[]; recs: { id: string; kind?: string; photos?: string[]; deleted?: boolean }[]; photos?: number }
export const backupDoc = (settings: unknown, kinds: unknown[], recs: BackupDoc['recs'], photos?: number): BackupDoc => ({ app: 'jachwi', version: 1, exportedAt: new Date().toISOString(), settings, kinds, recs: recs.filter(r => !r.deleted && r.kind !== 'stress'), ...(photos != null ? { photos } : {}) });
// 기록이 쓰는 사진의 id(표지와 사진 목록). 지운 기록과 속도 테스트 기록은 뺀다. 경로에 쓰므로 글자, 숫자, 빼기표만 받는다
export const photoIds = (recs: BackupDoc['recs']): string[] => [...new Set(recs.filter(r => !r.deleted && r.kind !== 'stress').flatMap(r => Array.isArray(r.photos) ? r.photos : []).filter(id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id)))];
export const photoPath = (id: string, size: 'full' | 'thumb') => `사진/${id}/${size}.jpg`;
// 자동 백업 파일 이름과 보관: 결_2026-12-01.json(기록만) 또는 결_2026-12-01.zip(사진 포함). 예전 이름(자취_)도 같은 규칙으로 센다
export const BACKUP_NAME = /^(결|자취)_(\d{4}-\d{2}-\d{2})\.(json|zip)$/;
// 보관 기간이 지나 지울 파일: 날짜가 늦은 것부터 keep일 치를 남긴다(같은 날의 json과 zip은 하루로 센다)
export function staleBackups(names: string[], keep: number): string[] {
  const days = [...new Set(names.map(n => n.match(BACKUP_NAME)?.[2]).filter(Boolean) as string[])].sort().reverse(), live = new Set(days.slice(0, Math.max(1, keep)));
  return names.filter(n => { const d = n.match(BACKUP_NAME)?.[2]; return !!d && !live.has(d); });
}
