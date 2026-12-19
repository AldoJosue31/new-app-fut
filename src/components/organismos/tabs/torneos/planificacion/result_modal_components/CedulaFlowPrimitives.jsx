import styled, { css, keyframes } from 'styled-components';
import { v } from '../../../../../../styles/variables';
import { ScanBody } from '../../TournamentScanLayout';

export const Action = styled.button`
  box-sizing:border-box;min-height:var(--result-modal-action-height,40px);padding:var(--result-modal-action-padding,9px 16px);border-radius:10px;font:inherit;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;
  &:disabled{cursor:wait;opacity:.62;} &:focus-visible{outline:3px solid ${v.colorPrincipal}44;outline-offset:2px;}
  @media(max-width:600px){flex:1;min-height:44px;}
`;
export const PrimaryAction = styled(Action)`border:1px solid ${v.colorPrincipal};background:${v.colorPrincipal};color:#fff;`;
export const SecondaryAction = styled(Action)`border:1px solid ${({ theme }) => theme.bg4};background:transparent;color:${({ theme }) => theme.text};&:hover:not(:disabled){background:${({ theme }) => theme.bg3};}`;
export const PreviewFrame = styled.div`
  position:relative;height:clamp(420px,64vh,680px);min-width:0;min-height:min(200px,50dvh);flex:1;border-radius:14px;overflow:hidden;background:#101010;display:flex;align-items:center;justify-content:center;
  > a{position:absolute;inset:0;display:block;}
  a:focus-visible{outline:3px solid ${v.colorPrincipal};outline-offset:-3px;}
  img{position:absolute;inset:10px;display:block;width:calc(100% - 20px);height:calc(100% - 20px);object-fit:contain;object-position:center;}
  @media(max-width:700px){height:min(58vh,560px);min-height:320px;}
`;

export const cedulaPreviewZoomStyles = css`
  cursor:zoom-in;
  &:focus-visible{outline:3px solid ${v.colorPrincipal};outline-offset:-3px;}
  img{
    transition:transform 240ms cubic-bezier(.22,1,.36,1), filter 240ms ease;
    transform-origin:var(--preview-zoom-x,50%) var(--preview-zoom-y,50%);
    will-change:transform;
  }
  &[data-zoom-ready='false'] img{transform:none;filter:none;transition:none;}
  @media (hover:hover) and (pointer:fine){
    &:hover:not([data-zoom-ready='false']) img{
      transform:scale(${({$zoomClicks = 0})=>1.8 + ($zoomClicks * .6)});
      filter:saturate(1.03) contrast(1.02);
    }
  }
  @media(max-width:960px){
    cursor:default;
    &:hover img{transform:none;filter:none;}
  }
  @media(prefers-reduced-motion:reduce){
    img{transition:none;}
    &:hover img{transform:none;filter:none;}
  }
`;

export const ScanMatchContext = styled.section`
  display:grid;
  flex-shrink:0;
  grid-template-columns:auto minmax(0,1fr) auto;
  align-items:center;
  gap:12px;
  min-height:48px;
  padding:9px 12px;
  border:1px solid ${({theme})=>theme.bg4};
  border-radius:12px;
  background:${({theme})=>theme.bg3};
  color:${({theme})=>theme.text};
  .context-label{font-size:.78rem;font-weight:700;opacity:.76;}
  .context-teams{display:flex;align-items:center;justify-content:center;gap:9px;min-width:0;}
  .context-teams strong{min-width:0;max-width:42%;overflow-wrap:anywhere;text-align:center;font-size:.92rem;line-height:1.25;}
  .context-versus{flex:0 0 auto;padding:2px 7px;border-radius:999px;background:${({theme})=>theme.bgcards};font-size:.7rem;font-weight:800;opacity:.78;}
  .context-schedule{font-size:.76rem;font-weight:650;text-align:right;white-space:nowrap;opacity:.72;}
  @media(max-width:700px){
    grid-template-columns:1fr auto;
    gap:7px 10px;
    .context-teams{grid-column:1/-1;grid-row:2;justify-content:flex-start;}
    .context-teams strong{max-width:calc(50% - 24px);}
    .context-schedule{grid-column:2;grid-row:1;max-width:52vw;white-space:normal;}
  }
  @media(max-width:440px){
    grid-template-columns:1fr;
    .context-label,.context-schedule{grid-column:1;text-align:left;}
    .context-label{grid-row:1;}
    .context-teams{grid-row:2;}
    .context-schedule{grid-row:3;max-width:none;}
  }
`;

export const ScanErrorNotice = styled.div`
  display:flex;gap:10px;padding:12px;flex-shrink:0;
  border:1px solid ${v.rojo}55;border-radius:10px;background:${v.rojo}0a;
  color:${({theme})=>theme.text};font-size:.82rem;line-height:1.4;
  >svg{flex-shrink:0;color:${v.rojo};font-size:1.2rem;}
  p{margin:5px 0;}
  small{display:block;opacity:.65;overflow-wrap:anywhere;}
`;
export const ScanShortcut = styled.span`
  align-self:center;
  margin-right:auto;
  color:${({theme})=>theme.text};
  font-size:.78rem;
  opacity:.68;
  kbd{
    display:inline-flex;
    min-width:26px;
    min-height:24px;
    align-items:center;
    justify-content:center;
    margin:0 3px;
    padding:2px 7px;
    border:1px solid ${({theme})=>theme.bg4};
    border-radius:6px;
    background:${({theme})=>theme.bg3};
    color:${({theme})=>theme.text};
    font:inherit;
    font-weight:750;
    opacity:1;
  }
`;

export const ScanProgressButton = styled(Action)`
  position:relative;overflow:hidden;isolation:isolate;border:1px solid ${({$scanning})=>$scanning ? "#17212b" : v.colorPrincipal};background:${({$scanning})=>$scanning ? "#17212b" : v.colorPrincipal};color:#fff;min-width:156px;
  &::before{content:"";position:absolute;inset:0;z-index:0;background:${v.colorPrincipal};transform:scaleX(${({$progress=100})=>Math.max(0,Math.min(100,$progress))/100});transform-origin:left center;transition:transform 220ms cubic-bezier(.22,1,.36,1);}
  .button-content{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:7px;}
  &:disabled{opacity:1;}
  @media(prefers-reduced-motion:reduce){&::before{transition:none;}}
`;
const scanSweep = keyframes`0%{transform:translateY(-56px);opacity:0;}10%{opacity:1;}90%{opacity:1;}100%{transform:translateY(calc(100% + 8px));opacity:0;}`;
const statusPulse = keyframes`0%,100%{opacity:.82;}50%{opacity:1;}`;
const reviewReveal = keyframes`
  0%{opacity:0;transform:translateY(14px);filter:blur(8px);}
  100%{opacity:1;transform:translateY(0);filter:blur(0);}
`;
const reviewRevealLeft = keyframes`
  0%{opacity:0;transform:translateX(-18px);filter:blur(8px);}
  100%{opacity:1;transform:translateX(0);filter:blur(0);}
`;
const reviewRevealRight = keyframes`
  0%{opacity:0;transform:translateX(18px);filter:blur(8px);}
  100%{opacity:1;transform:translateX(0);filter:blur(0);}
`;
export const ReviewWorkspace = styled.div`
  display:grid;
  grid-template-columns:minmax(460px,540px) minmax(0,1fr);
  grid-template-rows:minmax(0,1fr);
  gap:18px;
  align-items:stretch;
  flex:1 1 0;
  min-height:min(320px,66dvh);
  animation:${reviewReveal} 320ms cubic-bezier(.16,1,.3,1) both;

  @media(max-width:960px){
    grid-template-columns:1fr;
    grid-template-rows:auto;
    gap:14px;
    flex:none;
    min-height:0;
  }

  @media(prefers-reduced-motion:reduce){
    animation:none;
  }
`;
export const ReviewMediaPanel = styled.aside`
  display:flex;
  flex-direction:column;
  gap:12px;
  min-width:0;
  padding:12px;
  border:1px solid ${({theme})=>theme.bg4};
  border-radius:16px;
  background:${({theme})=>theme.bgcards};
  min-height:0;
  overflow:hidden;
  animation:${reviewRevealLeft} 380ms cubic-bezier(.16,1,.3,1) both;

  @media(prefers-reduced-motion:reduce){
    animation:none;
  }
`;
export const ReviewMediaHeader = styled.header`
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:10px;
  min-width:0;

  >div{display:flex;flex-direction:column;gap:3px;min-width:0;}
  span{font-size:.72rem;line-height:1.35;letter-spacing:.08em;text-transform:uppercase;opacity:.62;}
  strong{font-size:.94rem;line-height:1.35;}
  small{max-width:28ch;font-size:.74rem;line-height:1.4;text-align:right;opacity:.7;}

  @media(max-width:700px){
    flex-direction:column;
    small{max-width:none;text-align:left;}
  }
`;
export const ReviewPreviewFrame = styled(PreviewFrame)`
  flex:1 1 0;
  height:auto;
  min-height:0;
  ${cedulaPreviewZoomStyles}

  @media(max-width:960px){
    height:min(58dvh,580px);
    flex:none;
  }
`;
export const ReviewSidebar = styled.div`
  display:flex;
  flex-direction:column;
  gap:16px;
  min-width:0;
  height:100%;
  min-height:0;
  overflow-y:auto;
  overflow-x:hidden;
  overscroll-behavior:contain;
  scroll-padding-block:2px 16px;
  padding-right:6px;
  scrollbar-gutter:stable;
  scrollbar-width:thin;
  scrollbar-color:${({theme})=>theme.colorScroll} transparent;
  animation:${reviewRevealRight} 380ms cubic-bezier(.16,1,.3,1) 70ms both;

  > *{
    flex:0 0 auto;
  }

  &::-webkit-scrollbar{width:7px;}
  &::-webkit-scrollbar-track{background:transparent;border-radius:999px;margin-block:4px;}
  &::-webkit-scrollbar-thumb{
    min-height:36px;
    border:1px solid transparent;
    border-radius:999px;
    background:${({theme})=>theme.colorScroll};
    background-clip:padding-box;
  }

  @media(prefers-reduced-motion:reduce){
    animation:none;
  }

  @media(max-width:960px){
    height:auto;
    overflow:visible;
    padding-right:0;
  }
`;

export const ReviewScrollArea = styled(ScanBody)`
  display:flex;
  flex-direction:column;
  gap:18px;
  flex:1 1 0;
  min-height:0;
  &:focus-visible{
    outline:3px solid ${v.colorPrincipal}44;
    outline-offset:-1px;
  }
`;
export const PreviewFallback = styled.div`
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;color:#fff;
  svg{font-size:2.2rem;color:${v.colorPrincipal};}strong{font-size:.96rem;}span{max-width:34ch;font-size:.84rem;overflow-wrap:anywhere;}small{max-width:46ch;font-size:.76rem;line-height:1.4;opacity:.68;}
`;
export const ScanningOverlay = styled.div`
  position:absolute;inset:0;overflow:hidden;background:rgba(7,14,20,.34);display:flex;align-items:flex-end;justify-content:center;padding:18px;
  .scan-line{position:absolute;left:5%;right:5%;top:0;height:100%;background:linear-gradient(to bottom,${v.colorPrincipal} 0 2px,${v.colorPrincipal}2b 2px,transparent 56px);animation:${scanSweep} 2.1s cubic-bezier(.45,0,.55,1) infinite;}
  .scan-status{position:relative;display:flex;align-items:center;gap:8px;min-height:38px;padding:8px 12px;border-radius:10px;background:rgba(7,14,20,.88);color:#fff;font-size:.82rem;animation:${statusPulse} 1.4s ease-in-out infinite;}
  .scan-status svg{color:${v.colorPrincipal};font-size:1rem;}.scan-status strong{font-variant-numeric:tabular-nums;min-width:34px;text-align:right;}
  @media(prefers-reduced-motion:reduce){.scan-line{top:50%;height:56px;animation:none;opacity:1;}.scan-status{animation:none;}}
`;
