import React, { useEffect, useState, useRef } from "react";
import styled from "styled-components";
import { v } from "../../../../styles/variables";
import { 
  RiBuilding2Line, 
  RiAddLine, 
  RiPencilLine, 
  RiDeleteBinLine, 
  RiFolder3Line,
  RiDraggable,
  RiSettings3Line
} from "react-icons/ri";
import { Card } from "../../../moleculas/Card";
import { CardHeader } from "../../../moleculas/CardHeader";
import { BtnGreen } from "../../../moleculas/BtnGreen";
import { Modal } from "../../Modal";
import { InputText2 } from "../../formularios/InputText2";
import { Btnsave } from "../../../moleculas/Btnsave";
import { ConfirmModal } from "../../ConfirmModal";
import { Skeleton } from "../../../atomos/Skeleton";
import { notify } from "../../../../lib/notifications/notify.js";
import { useDivisionStore } from "../../../../store/DivisionStore";

// Opciones predefinidas para facilitar la creación de categorías
const PRESET_CATEGORIES = ["Varonil", "Femenil", "Infantil", "Veteranos", "Libre"];
const UNCATEGORIZED = { id: null, name: "Sin categoría" };

export function LigaDivisionsTab({ 
  onAddCategory, 
  onEditCategory,
  onDeleteCategory,
  onAddDivision, 
  onEditDivision, 
  onDeleteDivision, 
  loading 
}) {
  const { categorias, divisiones, isLoading, fetchDivisiones, updateDivisionTiers } = useDivisionStore();

  useEffect(() => {
    void fetchDivisiones({ silent: divisiones.length > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchDivisiones]);

  const [modal, setModal] = useState({ open: false, type: '', data: null, targetCategory: null });
  const [deleteModal, setDeleteModal] = useState({ open: false, type: '', id: null, name: '' });
  const [moveModal, setMoveModal] = useState({ open: false, source: null, targetCategoryId: null, targetCategoryName: '' });

  const [formValue, setFormValue] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [formError, setFormError] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const pendingActionRef = useRef(false);

  const runAction = async (type, action) => {
    if (pendingActionRef.current) return;
    pendingActionRef.current = true;
    setPendingAction(type);
    try {
      await action();
    } catch (error) {
      console.error("Error al actualizar la estructura de la liga:", error);
      notify.error("No se pudo completar la operación.");
    } finally {
      pendingActionRef.current = false;
      setPendingAction(null);
    }
  };

  const refreshStructure = async () => {
    const refreshed = await fetchDivisiones({ force: true, silent: true });
    if (refreshed === false) {
      notify.warning("Se guardó el cambio. Recarga la página para ver la estructura actualizada.");
    }
  };

  const handleOpen = (type, data = null, targetCategoryObj = null) => {
    setModal({ open: true, type, data, targetCategory: targetCategoryObj });
    setCategoryName(type === 'editCategory' ? data.name : "");
    setFormValue(type === 'editDivision' ? data.name : "");
    setFormError("");
  };

  const isCategoryForm = modal.type === 'addCategory' || modal.type === 'editCategory';
  const saving = pendingAction === "save";
  const deleting = pendingAction === "delete";
  const moving = pendingAction === "move";
  const categoryGroups = divisiones.some((division) => division.category_id == null)
    ? [...categorias, UNCATEGORIZED]
    : categorias;

  const nextTier = (categoryId) => divisiones
    .filter((division) => division.category_id === categoryId)
    .reduce((maxTier, division) => Math.max(maxTier, division.tier ?? 0), 0) + 1;

  const handleSubmit = (event) => {
    event.preventDefault();
    const name = (isCategoryForm ? categoryName : formValue).trim();
    if (!name) {
      setFormError("Escribe un nombre para guardar.");
      return;
    }

    void runAction("save", async () => {
      let success;
      switch (modal.type) {
        case 'addCategory':
          success = await onAddCategory(name);
          break;
        case 'editCategory':
          success = await onEditCategory(modal.data.id, name);
          break;
        case 'addDivision': {
          const categoryId = modal.targetCategory.id;
          success = await onAddDivision({ name, category_id: categoryId, tier: nextTier(categoryId) });
          break;
        }
        case 'editDivision':
          success = await onEditDivision(modal.data.id, { name });
          break;
      }
      if (success) {
        setModal({ ...modal, open: false });
        await refreshStructure();
      } else {
        setFormError("No se pudo guardar el cambio. Inténtalo de nuevo.");
      }
    });
  };

  const confirmDelete = () => runAction("delete", async () => {
    const deleteItem = deleteModal.type === 'category' ? onDeleteCategory : onDeleteDivision;
    const success = await deleteItem(deleteModal.id);
    setDeleteModal({ ...deleteModal, open: false });
    if (success) await refreshStructure();
  });

  const dragItem = useRef(null);
  const divisionsInCategory = (categoryId) => divisiones
    .filter((division) => (division.category_id ?? null) === categoryId)
    .sort((a, b) => (a.tier ?? Infinity) - (b.tier ?? Infinity) || a.id - b.id);

  const handleDragStart = (e, categoryId, div) => {
    if (pendingActionRef.current) {
      e.preventDefault();
      return;
    }
    dragItem.current = { categoryId, div };
  };

  const handleDrop = (e, targetCategory, targetIndex) => {
    e.preventDefault();
    e.stopPropagation();
    const source = dragItem.current;
    dragItem.current = null;
    if (!source || pendingActionRef.current) return;

    if (source.categoryId !== targetCategory.id) {
      if (targetCategory.id === null) return;
      setMoveModal({
        open: true,
        source,
        targetCategoryId: targetCategory.id,
        targetCategoryName: targetCategory.name,
      });
      return;
    }

    const ordered = divisionsInCategory(source.categoryId);
    const sourceIndex = ordered.findIndex((division) => division.id === source.div.id);
    const destinationIndex = targetIndex ?? ordered.length - 1;
    if (sourceIndex < 0 || sourceIndex === destinationIndex) return;

    const [division] = ordered.splice(sourceIndex, 1);
    ordered.splice(destinationIndex, 0, division);
    void runAction("reorder", async () => {
      await updateDivisionTiers(ordered.map((entry, index) => ({ ...entry, tier: index + 1 })));
      await refreshStructure();
    });
  };

  const confirmCategoryMove = () => runAction("move", async () => {
    const { source, targetCategoryId } = moveModal;
    const success = await onEditDivision(source.div.id, {
      category_id: targetCategoryId,
      tier: nextTier(targetCategoryId),
    });

    setMoveModal({ ...moveModal, open: false });
    if (success) await refreshStructure();
  });

  if (loading || (isLoading && categoryGroups.length === 0 && !pendingAction)) {
    return (
      <Card maxWidth="900px">
        <HeaderContainer>
            <CardHeader Icono={RiBuilding2Line} titulo="Categorías y Divisiones" subtitulo="Gestión de jerarquías" />
            <Skeleton width="160px" height="40px" radius="12px" />
        </HeaderContainer>
        <CategoriesWrapper>
            {[1, 2, 3].map((i) => (
                <Skeleton key={i} width="100%" height="200px" radius="12px" />
            ))}
        </CategoriesWrapper>
      </Card>
    );
  }

  return (
    <Card maxWidth="900px">
        <HeaderContainer>
            <CardHeader Icono={RiBuilding2Line} titulo="Estructura de la Liga" subtitulo="Agrupa en categorías y divisiones" />
            <div className="action-area">
                <BtnGreen 
                    titulo="Nueva Categoría" 
                    icono={<RiAddLine/>} 
                    disabled={!!pendingAction}
                    funcion={() => handleOpen('addCategory')} 
                />
            </div>
        </HeaderContainer>
        
        {categorias.length === 0 && (
            <EmptyMsg>No hay categorías creadas. Comienza agregando una.</EmptyMsg>
        )}

        <CategoriesWrapper>
            {categoryGroups.map((cat) => {
                const divsOfCat = divisionsInCategory(cat.id);

                return (
                <CategoryBlock 
                  key={cat.id ?? "uncategorized"}
                  onDrop={(e) => handleDrop(e, cat)}
                  onDragOver={(e) => e.preventDefault()}
                >
                    <CategoryHeader>
                        <div className="cat-title">
                            <RiFolder3Line />
                            <h3 title={cat.name}>{cat.name}</h3>
                            {cat.id !== null && <>
                              <button type="button" disabled={!!pendingAction} className="icon-btn edit-cat" onClick={() => handleOpen('editCategory', cat)} aria-label={`Editar categoría ${cat.name}`}><RiSettings3Line/></button>
                              <button type="button" disabled={!!pendingAction} className="icon-btn del-cat" onClick={() => setDeleteModal({open:true, type:'category', id:cat.id, name:cat.name})} aria-label={`Eliminar categoría ${cat.name}`}><RiDeleteBinLine/></button>
                            </>}
                        </div>
                        {cat.id !== null && <button type="button" disabled={!!pendingAction} className="add-div-btn" aria-label={`Agregar división a ${cat.name}`} onClick={() => handleOpen('addDivision', null, cat)}>
                            <RiAddLine /> <span className="btn-text">Agregar</span>
                        </button>}
                    </CategoryHeader>

                    <ListGrid>
                        {divsOfCat.length === 0 && (
                            <div style={{ padding: '10px', opacity: 0.5, fontSize: '13px', fontStyle: 'italic', textAlign: 'center' }}>
                                Arrastra una división aquí o presiona en "Agregar".
                            </div>
                        )}
                        {divsOfCat.map((div, index) => (
                            <ListItem 
                              key={div.id} draggable
                              onDragStart={(e) => handleDragStart(e, cat.id, div)}
                              onDrop={(e) => handleDrop(e, cat, index)}
                              onDragEnd={() => { dragItem.current = null; }}
                              onDragOver={(e) => e.preventDefault()}
                            >
                                <div className="drag-handle"><RiDraggable /></div>
                                <div className="info">
                                    <span className="name">{div.name}</span>
                                    <span className="meta">Nivel: {div.tier || index + 1}</span>
                                </div>
                                <div className="actions">
                                    <button type="button" disabled={!!pendingAction} className="btn-edit" onClick={() => handleOpen('editDivision', div, cat)} aria-label={`Editar división ${div.name}`}><RiPencilLine/></button>
                                    <button type="button" disabled={!!pendingAction} className="btn-del" onClick={() => setDeleteModal({open:true, type:'division', id:div.id, name:div.name})} aria-label={`Eliminar división ${div.name}`}><RiDeleteBinLine/></button>
                                </div>
                            </ListItem>
                        ))}
                    </ListGrid>
                </CategoryBlock>
            )})}
        </CategoriesWrapper>

        {/* Modales... */}
        <Modal 
            isOpen={modal.open} onClose={() => setModal({...modal, open:false})}
            closeDisabled={saving}
            title={
                modal.type === 'addCategory' ? "Nueva Categoría" : 
                modal.type === 'editCategory' ? "Renombrar Categoría" : 
                modal.type === 'addDivision' ? "Nueva División" : "Editar División"
            }
        >
           <ModalContent onSubmit={handleSubmit}>
               {isCategoryForm && (
                   <>
                       {modal.type === 'addCategory' && (
                           <>
                               <span className="field-label">Opciones comunes</span>
                               <PresetsContainer>
                                   {PRESET_CATEGORIES.map(preset => (
                                       <PresetChip
                                           key={preset}
                                           type="button"
                                           $active={categoryName === preset}
                                           disabled={saving}
                                           onClick={() => { setCategoryName(preset); setFormError(""); }}
                                       >
                                           {preset}
                                       </PresetChip>
                                   ))}
                               </PresetsContainer>
                               <label htmlFor="category-name" style={{ marginTop: '10px' }}>O escribe una personalizada</label>
                           </>
                       )}
                       {modal.type === 'editCategory' && <label htmlFor="category-name">Nombre de la Categoría</label>}
                       
                       <InputText2>
                          <input 
                              id="category-name"
                              className="form__field" 
                              value={categoryName} 
                              onChange={(e) => { setCategoryName(e.target.value); setFormError(""); }}
                              disabled={saving}
                              aria-invalid={!!formError && !categoryName.trim()}
                              aria-describedby={formError ? "structure-form-error" : undefined}
                              autoFocus 
                              placeholder="Ej. Juvenil B" 
                          />
                       </InputText2>
                   </>
               )}

               {(modal.type === 'addDivision' || modal.type === 'editDivision') && (
                   <>
                       <label htmlFor="division-category">Categoría</label>
                       <InputText2>
                          <input id="division-category" className="form__field" value={modal.targetCategory?.name ?? ""} disabled style={{ opacity: 0.6 }} />
                       </InputText2>
                       <br/>
                       <label htmlFor="division-name">Nombre de la División</label>
                       <InputText2>
                          <input id="division-name" className="form__field" value={formValue} onChange={(e) => { setFormValue(e.target.value); setFormError(""); }} disabled={saving} aria-invalid={!!formError && !formValue.trim()} aria-describedby={formError ? "structure-form-error" : undefined} autoFocus placeholder="Ej. Primera División" />
                       </InputText2>
                   </>
               )}

               {formError && <p id="structure-form-error" className="form-error" role="alert">{formError}</p>}
               <div className="footer-modal">
                   <Btnsave titulo="Guardar" bgcolor={v.colorPrincipal} loading={saving} />
               </div>
           </ModalContent>
        </Modal>

        <ConfirmModal 
            isOpen={deleteModal.open} onClose={() => setDeleteModal({...deleteModal, open:false})}
            onConfirm={confirmDelete} 
            title={`Eliminar ${deleteModal.type === 'category' ? 'Categoría' : 'División'}`} 
            message={`¿Eliminar "${deleteModal.name}"? Esta acción es permanente.`}
            loading={deleting}
            loadingMessage="Eliminando…"
        />

        <ConfirmModal 
            isOpen={moveModal.open} onClose={() => setMoveModal({...moveModal, open:false})}
            onConfirm={confirmCategoryMove} 
            title="Cambiar de Categoría" 
            message={`¿Mover la división "${moveModal.source?.div?.name}"?`}
            subMessage={`➔ A: "${moveModal.targetCategoryName}"`}
            confirmText="Sí, Mover"
            confirmColor={v.colorPrincipal}
            thinButtons={true}
            loading={moving}
            loadingMessage="Moviendo división…"
        />
    </Card>
  );
}

// --- STYLES RESPONSIVE ---
const HeaderContainer = styled.div`
  display: flex; flex-direction: column; gap: 15px; margin-bottom: 25px;
  @media (min-width: 768px) { flex-direction: row; justify-content: space-between; align-items: center; }
  .action-area { display: flex; justify-content: flex-start; @media (min-width: 768px) { justify-content: flex-end; } }
`;

// Usamos Flexbox para un flujo natural y no forzado
const CategoriesWrapper = styled.div` 
  display: flex; 
  flex-wrap: wrap; /* Permite que bajen de línea si no caben */
  gap: 20px; 
  align-items: flex-start; 
`;

const CategoryBlock = styled.div`
  background: ${({theme}) => theme.bgtotal};
  border: 1px solid ${({theme}) => theme.bg4};
  border-radius: 12px;
  padding: 15px 20px;
  display: flex;
  flex-direction: column;
  
  /* MAGIA FLEXBOX:
     1. 'flex-grow: 1' (Toma el espacio que sobre)
     2. 'flex-basis: 260px' (Intenta medir 260px, lo que acomoda ~3 en tu Card de 900px)
     Resultado: 1 carta = 100%, 2 cartas = 50%, 3 cartas = 33% 
  */
  flex: 1 1 260px;
  max-width: 100%;
`;

const CategoryHeader = styled.div`
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;
  border-bottom: 1px solid ${({theme}) => theme.bg4}; padding-bottom: 10px;
  gap: 10px;
  
  .cat-title {
    display: flex; align-items: center; gap: 8px; color: ${({theme}) => theme.text};
    flex: 1; min-width: 0; /* Permite que el texto se acorte si la tarjeta se hace pequeña */
    
    h3 { 
        margin: 0; font-size: 15px; font-weight: 700; margin-right: 5px; 
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    
    svg { font-size: 18px; color: ${({theme}) => theme.primary}; flex-shrink: 0; }
    
    .icon-btn { background: transparent; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 16px; transition: 0.2s; flex-shrink: 0;}
    .edit-cat { color: ${({theme}) => theme.text}; opacity: 0.5; &:hover { opacity: 1; color: ${({theme}) => theme.primary};} }
    .del-cat { color: ${({theme}) => theme.text}; opacity: 0.5; &:hover { opacity: 1; color: ${v.rojo};} }
  }
  
  .add-div-btn {
    background: transparent; border: 1px dashed ${({theme}) => theme.bg4}; color: ${({theme}) => theme.text};
    display: flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 6px; cursor: pointer;
    font-size: 12px; transition: 0.2s; flex-shrink: 0;
    &:hover { border-color: ${({theme}) => theme.primary}; color: ${({theme}) => theme.primary}; }
    
    @media (max-width: 400px) {
        .btn-text { display: none; }
        padding: 5px 8px;
    }
  }
`;

const ListGrid = styled.div` display: flex; flex-direction: column; gap: 10px; min-height: 50px; `;

const ListItem = styled.div`
    display: flex; align-items: center; padding: 12px 15px; border-radius: 8px;
    background: ${({theme}) => theme.bgcards}; border: 1px solid transparent; cursor: grab;
    &:active { cursor: grabbing; border: 1px dashed ${({theme}) => theme.primary}; opacity: 0.8; }
    
    .drag-handle { margin-right: 15px; color: ${({theme}) => theme.text}; opacity: 0.4; font-size: 18px; }
    .info { 
        display: flex; flex-direction: column; flex: 1; overflow: hidden;
        .name { font-weight: 600; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;} 
        .meta { font-size: 11px; opacity: 0.6; margin-top: 2px; } 
    }
    
    .actions { 
      display: flex; gap: 4px; 
      button { border: none; width: 28px; height: 28px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: 0.2s;} 
      .btn-edit { color: ${({theme})=>theme.primary}; background: ${({theme})=>theme.bgtotal}; &:hover{ filter: brightness(1.2); } } 
      .btn-del { color: ${v.rojo}; background: ${({theme})=>theme.bgtotal}; &:hover{ filter: brightness(1.2); } } 
    }
`;

const EmptyMsg = styled.div` width: 100%; text-align: center; padding: 30px; opacity: 0.5; font-style: italic; background: ${({theme})=>theme.bgtotal}; border-radius: 12px; `;
const ModalContent = styled.form`
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 10px;
  .footer-modal { display: flex; justify-content: flex-end; margin-top: 15px; }
  label, .field-label { font-size: 13px; font-weight: 600; margin-bottom: 2px; }
  .form-error { color: ${v.rojo}; font-size: 13px; margin: 4px 0; }
`;

// --- NUEVOS ESTILOS PARA LOS CHIPS (PRESETS) ---
const PresetsContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
`;

const PresetChip = styled.button`
  background: ${({ $active, theme }) => $active ? theme.primary : 'transparent'};
  color: ${({ $active, theme }) => $active ? '#fff' : theme.text};
  border: 1px solid ${({ $active, theme }) => $active ? theme.primary : theme.bg4};
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease-in-out;
  
  &:hover {
    border-color: ${({ theme }) => theme.primary};
    color: ${({ $active, theme }) => $active ? '#fff' : theme.primary};
  }
`;
