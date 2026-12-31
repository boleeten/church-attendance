export type Role = "teacher" | "head" | "admin" | "super" | "owner";
export type Mark = "P" | "A"; // 출석 / 결석 (값이 없으면 미확인)
export type Gender = "남" | "여";
export type StudentStatus = "등록" | "새친구" | "장결자" | "교회이동" | "졸업" | "진급예정";
/** 진급예정: 다음 학년도에 첫 학년으로 올라올 학생. 미리 첫 학년 반을 정해 두지만 출석·집계·교사 화면에는 나오지 않는다 */
export const isPreRegistered = (s: StudentStatus) => s === "진급예정";
/** 재적(등록) 학생: 전체 인원·부별 인원·출석률 집계 대상. 새친구는 재적에 넣지 않는다 */
export const isEnrolled = (s: StudentStatus) => s === "등록";
/** 반 출석부에 오르는 학생: 등록 + 새친구 (새친구반 출석체크·3주 연속 출석 판단) */
export const attendsClass = (s: StudentStatus) => s === "등록" || s === "새친구";
export type AssignKind = "담임" | "보조";

export interface User {
  id: string;
  loginId: string;
  name: string;
  password: string; // 데모 모드 전용. Supabase 모드에서는 사용하지 않는다.
  roles: Role[];
  group: 1 | 2 | null;
  title?: string; // 목사님, 행정팀장 등
  active: boolean;
  mustChangePassword: boolean;
  pushAllowed: boolean;
  adminScope?: string;
  /** 교사 전화번호 */
  phone?: string;
  /** 교사 사진(작게 줄인 data URL). 첫 화면이 뜬 뒤 따로 받는다 */
  photo?: string;
}

export interface ClassRoom {
  id: string;
  group: 1 | 2;
  grade: number;
  no: number;
  capacity: number;
}

export interface Assignment {
  userId: string;
  classId: string;
  kind: AssignKind;
}

export interface Student {
  id: string;
  name: string;
  /** 성별. 예전에 등록한 학생은 비어 있을 수 있다 */
  gender?: Gender | null;
  /** 생년월일 YYYY-MM-DD. 비어 있을 수 있다 */
  birthDate?: string | null;
  classId: string;
  status: StudentStatus;
  phone: string;
  guardianPhone: string;
  guardianRel: string;
  photo?: string;
}

export interface SessionState {
  completed: boolean;
  savedAt: string; // ISO
  savedBy: string;
}

export interface Note {
  id: string;
  studentId: string;
  date: string; // 주일
  reason: string | null;
  content: string;
  authorId: string;
  createdAt: string;
  /** 최고 관리자의 심방 답변 */
  reply?: string | null;
  replyBy?: string | null;
  replyAt?: string | null;
}

/** 심방노트 아래 대화 한 줄 (목사님 답변 · 교사 답글) */
export interface NoteComment {
  id: string;
  noteId: string;
  authorId: string;
  body: string;
  createdAt: string;
  updatedAt?: string | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  kind: "student" | "teacher" | "reply" | "message";
  title: string;
  body: string;
  date: string; // 대상 주일
  createdAt: string;
  read: boolean;
  /** 누르면 이동할 화면. 없으면 해당 주일 출석체크 화면 */
  link?: string | null;
}

export interface NotifLog {
  id: string;
  at: string;
  mode: "자동" | "수동";
  userId: string;
  target: string;
  result: "성공" | "실패" | "권한 미허용";
}

export interface AuditLog {
  id: string;
  at: string;
  actorId: string;
  type: string;
  target: string;
  before: string;
  after: string;
}

export interface MessageLink {
  url: string;
  label?: string;
}

/** 관리자가 교사에게 보내는 메세지. 여러 명에게 보내도 1건이다 */
export interface TeacherMessage {
  id: string;
  title: string;
  body: string;
  /** Supabase 모드: 저장소 경로(`${id}/1.jpg`), 데모 모드: data URL */
  images: string[];
  links: MessageLink[];
  senderId: string | null;
  createdAt: string;
  /** 관리자가 '삭제'한 시각. 관리자 목록에서만 숨기고 교사는 계속 본다 */
  hiddenAt?: string | null;
}

/** 받는 사람별 읽음 기록 */
export interface MessageReceipt {
  messageId: string;
  userId: string;
  readAt: string | null;
  /** 교사가 자기 메세지함에서 지운 시각 */
  deletedAt?: string | null;
}

export interface Settings {
  year: number;
  studentNotifyTime: string;
  studentNotifyOn: boolean;
  teacherNotifyTime: string;
  teacherNotifyOn: boolean;
  sheetLastSuccess: string | null;
  sheetLastFail: string | null;
  sheetSyncCount: number;
  sheetFailCount: number;
  /** 동기화할 구글 시트 파일 ID (교사 공유용 출석대장 / 관리자 전용) */
  sheetSharedId?: string | null;
  sheetPrivateId?: string | null;
  /** 계정 삭제 권한을 받은 사용자 ID (계정 총괄은 항상 가능) */
  accountDeleters?: string[];
  lastBackup: string | null;
}

/** 초등부 일정 (관리자가 등록, 교사는 보기만) */
export type ReplyAnswer = "yes" | "no" | "maybe";
export interface EventReply {
  /** `${eventId}:${userId}` */
  id: string;
  eventId: string;
  userId: string;
  answer: ReplyAnswer;
  updatedAt: string;
}
export interface EventComment {
  id: string;
  eventId: string;
  userId: string;
  body: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  /** 태그 id (lib/calendar.ts 의 EVENT_TAGS) */
  category: string;
  place: string | null;
  memo: string | null;
  startDate: string;
  endDate: string;
  /** "HH:MM". 비어 있으면 하루 종일 */
  startTime: string | null;
  endTime: string | null;
  /** 반복으로 함께 만든 일정끼리 같은 값. 앞부분이 반복 종류다 (lib/calendar.ts 의 seriesText) */
  seriesId?: string | null;
  /** 참석 확인 요청: 켜면 교사가 참석·불참·확인 중으로 답한다 */
  rsvp?: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Data {
  version: number;
  users: User[];
  classes: ClassRoom[];
  assignments: Assignment[];
  students: Student[];
  /** key: `${date}|${studentId}` */
  studentMarks: Record<string, Mark>;
  /** key: `${date}|${userId}` */
  teacherMarks: Record<string, Mark>;
  /** key: `${date}|class:${classId}` 또는 `${date}|group:${1|2}` */
  sessions: Record<string, SessionState>;
  notes: Note[];
  notifications: AppNotification[];
  notifLogs: NotifLog[];
  audits: AuditLog[];
  /** 교사별 메세지 (최신순) */
  messages?: TeacherMessage[];
  /** 심방노트 대화 */
  comments?: NoteComment[];
  receipts?: MessageReceipt[];
  /** 캘린더 일정 */
  events?: CalendarEvent[];
  /** 일정 참석 답변 (교사마다 일정당 하나) */
  eventReplies?: EventReply[];
  /** 일정 댓글 */
  eventComments?: EventComment[];
  /** 성경통독 모집 회차 */
  bibleRounds?: BibleRound[];
  /** 성경통독 신청서 */
  bibleApps?: BibleApp[];
  settings: Settings;
}

export const REASONS = ["질병", "가족 행사·여행", "늦잠", "연락 안 됨", "기타"] as const;

/** 양육일지: 학생마다 하나. 관리자가 CSV로 올리고 관리자와 그 반 교사가 본다 */
export interface CareLog {
  studentId: string;
  school: string;
  /** 출석상태 (진급예정 학생은 이 앱에 출석 기록이 없어서 CSV로 받는다) */
  attendance: string;
  worship: string;
  training: string;
  personality: string;
  family: string;
  health: string;
  visit: string;
  direction: string;
  /** 올린 때의 반·담임 (학년도 전환 뒤에도 남도록 글자로 저장) */
  classLabel: string;
  teacherLabel: string;
  updatedAt: string;
  updatedBy?: string | null;
}

/** 양육일지 항목 (CSV 머리글 = 화면 제목) */
export const CARE_FIELDS = [
  ["attendance", "출석상태"],
  ["worship", "예배·말씀·기도"],
  ["training", "훈련·신앙성장"],
  ["personality", "성향·관계"],
  ["family", "가족·가정신앙"],
  ["health", "건강·돌봄"],
  ["visit", "심방·기도제목"],
  ["direction", "양육 방향·인계"],
] as const;
export type CareField = (typeof CARE_FIELDS)[number][0];

/** 성경통독 모집 회차 (예: 2027 성경통독). open이면 공개 신청 페이지에서 신청을 받는다 */
export interface BibleRound {
  id: string;
  title: string;
  /** 이 회차의 학년도: 신청서의 학년을 지금 학년으로 바꿀 때 쓴다 */
  year: number;
  /** 그해 몇 번째 모집인지 (1~3, 1년에 최대 3회) */
  no?: number;
  /** 신청 페이지 맨 위 안내문 (기간·본문·문의 등) */
  intro?: string;
  open: boolean;
  createdAt: string;
}

/** 성경통독 신청서 한 건 */
export interface BibleApp {
  id: string;
  roundId: string;
  name: string;
  /** 예배 그룹: 1부·2부 */
  groupNo?: number | null;
  grade: number | null;
  classNo: number | null;
  phone: string;
  hope: string;
  /** 연결된 출석부 학생 (없으면 '확인 필요') */
  studentId?: string | null;
  /** form: 신청 페이지, import: 예전 구글폼 CSV */
  source: "form" | "import";
  /** 학년에서 '새친구'를 고른 신청 (학년·반 없음) */
  newFriend?: boolean;
  /** 학생 서약: 학생이 적은 학생 이름 */
  pledgeStudent?: string;
  /** 부모님 서약: 부모님 성함 */
  pledgeParent?: string;
  /** 취소된 신청서: 지우지 않고 남기되 명단·인원에서는 뺀다 */
  canceled?: boolean;
  createdAt: string;
}
