/** 배경이미지: 아래에 붙이고 윗부분은 흰색으로 흐려지게 한다 */
export const ThemeBgImage = ({ src }: { src: string }) => <span className="theme-bg" aria-hidden="true"><img src={src} alt="" /></span>;
