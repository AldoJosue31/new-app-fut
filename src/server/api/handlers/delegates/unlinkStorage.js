const planErrors = {
  assignment_changed: "La asignación del delegado cambió. Vuelve a abrir el formulario.",
  multiple_assignments:
    "La cuenta sigue vinculada a otro equipo. Puedes desvincularla de este equipo y conservarla.",
  storage_review:
    "Hay archivos que requieren revisión administrativa antes de eliminar esta cuenta.",
};

const prepareError = "No se pudieron proteger las imágenes del delegado. Intenta nuevamente.";

const getStoragePlan = async (adminClient, teamId, delegateId, apply) => {
  const { data, error } = await adminClient.rpc("prepare_delegate_storage", {
    p_team_id: teamId,
    p_delegate_id: delegateId,
    p_apply: apply,
  });
  if (error) throw error;

  const message = Object.hasOwn(planErrors, data?.error) && planErrors[data.error];
  if (message) throw Object.assign(new Error(message), { statusCode: 409 });
  if (!Array.isArray(data?.files)) throw new Error(prepareError);

  return data.files;
};

export const protectDelegateStorage = async ({
  adminClient,
  teamId,
  delegateId,
  prepareOnly,
}) => {
  const files = await getStoragePlan(adminClient, teamId, delegateId, false);
  if (files.length === 0) return;

  const logos = adminClient.storage.from("logos");
  const copies = files.filter(({ destination, copyReady }) => destination && !copyReady);
  for (let start = 0; start < copies.length; start += 8) {
    const results = await Promise.allSettled(
      copies.slice(start, start + 8).map(async ({ path, destination }) => {
        const { error } = await logos.copy(path, destination);
        if (error) throw error;
      }),
    );
    const failure = results.find(({ status }) => status === "rejected");
    if (failure) throw failure.reason;
  }

  if (prepareOnly) return;

  // Postgres switches the live image references only after all copies exist.
  const replacedFiles = await getStoragePlan(adminClient, teamId, delegateId, true);
  const revisions = new Map(replacedFiles.map(({ path, revision }) => [path, revision]));
  const remainingFiles = await getStoragePlan(adminClient, teamId, delegateId, false);
  if (remainingFiles.some(({ path, revision, destination }) =>
    destination || !revisions.has(path) || revisions.get(path) !== revision
  )) {
    throw new Error(prepareError);
  }

  const oldPaths = remainingFiles.map(({ path }) => path);
  for (let start = 0; start < oldPaths.length; start += 100) {
    const { error } = await logos.remove(oldPaths.slice(start, start + 100));
    if (error) throw error;
  }
};
