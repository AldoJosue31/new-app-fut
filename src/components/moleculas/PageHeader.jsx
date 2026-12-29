import React from 'react';
import styled from 'styled-components';
import { MdMenu } from 'react-icons/md';
import { Title } from '../atomos/Title';
import { useLayoutStore } from '../../store/LayoutStore.jsx';
import { v } from '../../styles/variables';
import { PanelSearch } from './PanelSearch';

const stackedSearchHeader = '(max-width: 46.25rem)';

const HeaderContainer = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  margin-bottom: ${(props) => props.$marginBottom || '30px'};
  transition: margin-bottom 0.3s ease;

  position: sticky;
  top: 0;
  z-index: 100;
  background-color: ${({ $withSearch, theme }) =>
    $withSearch ? 'transparent' : (theme.bgNav || theme.bgtotal || '#fff')};
  padding: ${({ $withSearch }) => ($withSearch ? '0' : '0 20px')};

  @media (max-width: 768px) {
    padding: ${({ $withSearch }) => ($withSearch ? '0' : '0 15px')};
  }
`;

const NavBar = styled.div`
  position: relative;
  z-index: 2;
  width: 100%;
  ${({ $withSearch, theme }) => $withSearch && `
    background-color: ${theme.bgNav || theme.bgtotal || '#fff'};
    background-image:
      radial-gradient(
        ellipse 55% 130% at 50% 0%,
        color-mix(in srgb, ${theme.primary || '#1cb0f6'} 4%, transparent) 0%,
        transparent 70%
      ),
      linear-gradient(
        180deg,
        color-mix(in srgb, ${theme.bg3 || '#fff'} 22%, ${theme.bgNav || theme.bgtotal || '#fff'}) 0%,
        ${theme.bgNav || theme.bgtotal || '#fff'} 60%,
        ${theme.bgNav || theme.bgtotal || '#fff'} 100%
      );
    border-bottom: 1px solid color-mix(in srgb, ${theme.text} 10%, transparent);
    box-shadow: 0 1px 8px rgba(0, 0, 0, ${theme.bodyRgba === '32,32,32' ? '0.24' : '0.06'});
    padding: 0 20px;

    @media (max-width: 768px) {
      padding: 0 15px;
    }
  `}
`;

const ContentWrapper = styled.div`
  width: 100%;
  max-width: ${(props) => props.$maxWidth || '100%'};
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0;
  /* Aseguramos que el wrapper ocupe altura completa si es necesario */
  padding-bottom: 0;
  ${({ $withSearch }) => $withSearch && 'container-type: inline-size;'}
`;

const TopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  position: relative;
  height: 36px;
  min-height: 36px;
  ${({ $withSearch }) => $withSearch && `
    display: grid;
    grid-template-columns: minmax(14.5rem, 1fr) minmax(0, 640px) minmax(14.5rem, 1fr);
    gap: 12px;
    height: auto;
    min-height: 52px;

    @container ${stackedSearchHeader} {
      grid-template-columns: auto minmax(0, 1fr);
      gap: 8px 12px;
      padding-block: 8px;
    }
  `}
  /* Añadimos un pequeño margen bottom si NO hay tabs, pero si hay tabs, el gap del wrapper lo maneja */
`;

const LeftArea = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  z-index: 2;
`;

const SearchTitle = styled(Title)`
  margin: 0;
  font-size: 1.25rem;
  line-height: 1.2;
  letter-spacing: -0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (min-width: 768px) {
    padding-left: 12px;
  }

  @container ${stackedSearchHeader} {
    font-size: 1.0625rem;
    letter-spacing: 0;
  }
`;

const CenterArea = styled.div`
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  width: auto;
  max-width: 60%;
  z-index: 1;
  
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  & > h1, & > div, & > span {
    display: block;
    transform: translateY(-1px);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin: 0;
    padding-bottom: 0;
    font-size: 24px;
    line-height: 1;
    
    @media (max-width: 768px) {
      font-size: 17px;
    }
  }
`;

const RightArea = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  z-index: 2;
  margin-left: auto;
  ${({ $withSearch }) => $withSearch && `
    justify-self: end;
    margin-left: 0;

    @container ${stackedSearchHeader} {
      grid-column: 1 / -1;
    }
  `}
`;

const MenuButton = styled.button`
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-left: -6px;
  padding: 0;
  border: 0;
  background: transparent;
  border-radius: 50%;
  transition: background-color 0.2s;
  color: ${({ theme }) => theme.text};

  &:hover {
    background-color: ${({ theme }) => theme.bg3 || 'rgba(0,0,0,0.05)'};
  }

  svg {
    font-size: 22px;
  }

  @media (min-width: 768px) { 
    display: none; 
  }
`;

const TabsContainer = styled.div`
  position: relative;
  z-index: 1;
  width: 100%;
  margin-top: 0px;
  ${({ $withSearch, theme }) => $withSearch && `
    background: linear-gradient(
      180deg,
      ${theme.bgtotal || '#fff'} 78%,
      color-mix(in srgb, ${theme.bgtotal || '#fff'} 0%, transparent) 100%
    );
    padding: 6px 20px 0;

    @media (max-width: 768px) {
      padding: 6px 15px 0;
    }
  `}
`;

const TabsInner = styled.div`
  width: 100%;
  max-width: ${(props) => props.$maxWidth || '100%'};
  margin: 0 auto;
`;

function SidebarMenuButton({ state, setState }) {
  const sidebarOpen = useLayoutStore((layout) => layout.sidebarOpen);
  const isOpen = state ?? sidebarOpen;

  return (
    <MenuButton
      type="button"
      aria-controls="app-sidebar"
      aria-expanded={isOpen}
      aria-label={isOpen ? "Cerrar menú" : "Abrir menú"}
      onClick={() => setState(!isOpen)}
    >
      <MdMenu aria-hidden="true" />
    </MenuButton>
  );
}

export const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

export const HeaderAction = styled.button`
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid ${({ $primary, theme }) => $primary
    ? "transparent"
    : `color-mix(in srgb, ${theme.text} 16%, transparent)`};
  border-radius: 8px;
  background: ${({ $primary, theme }) => $primary ? "#167a58" : theme.bgNav};
  color: ${({ $primary, theme }) => $primary ? "#fff" : theme.text};
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  svg {
    width: 14px;
    height: 14px;
  }

  @media (hover: hover) {
    &:hover:not(:disabled) {
      background: ${({ $primary, theme }) => $primary ? "#11684b" : theme.bg3};
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  @media (pointer: coarse) {
    min-height: 44px;
  }
`;

export const PageHeader = ({
  title,
  search,
  searchContext,
  showSearch = true,
  children,
  tabs,
  maxWidth,
  marginBottom,
  state,
  setState,
}) => {
  const resolvedSearch =
    search !== undefined
      ? search
      : showSearch
        ? <PanelSearch searchContext={searchContext} />
        : null;
  const withSearch = Boolean(resolvedSearch);
  return (
    <HeaderContainer $marginBottom={marginBottom} $withSearch={withSearch}>
      <NavBar $withSearch={withSearch}>
        <ContentWrapper $maxWidth={maxWidth} $withSearch={withSearch}>
          <TopRow $withSearch={withSearch}>
            <LeftArea>
              {setState && <SidebarMenuButton state={state} setState={setState} />}
              {withSearch && <SearchTitle as="h1">{title}</SearchTitle>}
            </LeftArea>

            {withSearch ? resolvedSearch : (
              <CenterArea>
                <Title>{title}</Title>
              </CenterArea>
            )}

            {children && (
              <RightArea $withSearch={withSearch}>
                {children}
              </RightArea>
            )}
          </TopRow>
        </ContentWrapper>
      </NavBar>

      {tabs && (
        <TabsContainer $withSearch={withSearch}>
          <TabsInner $maxWidth={maxWidth}>
            {tabs}
          </TabsInner>
        </TabsContainer>
      )}
    </HeaderContainer>
  );
};
