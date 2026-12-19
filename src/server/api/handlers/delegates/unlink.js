import {
  readJsonBody,
  sendError,
} from "../../httpContract.js";
import { authorizeTeamManager } from "./account.js";
import { protectDelegateStorage } from "./unlinkStorage.js";

export const createHandler = (dependencies = {}) => {
  const readBody = dependencies.readJsonBody || readJsonBody;
  const authorizeManager = dependencies.requireManager;
  const authorizeUser = dependencies.requireUser;
  const respondWithError = dependencies.sendError || sendError;
  const adminClient = dependencies.supabaseAdmin;
  const authorizeTeam = dependencies.authorizeTeamManager || authorizeTeamManager;

  return async function handler(req, res) {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    try {
      await authorizeManager(req);
      const { client, user } = await authorizeUser(req);
      const body = await readBody(req);
      const teamId = Number(body.teamId);
      if (!Number.isInteger(teamId) || teamId <= 0) {
        return res.status(400).json({ error: "teamId es obligatorio." });
      }

      if (
        body.deleteAccount !== undefined &&
        typeof body.deleteAccount !== "boolean"
      ) {
        return res.status(400).json({
          error: "La opción de eliminar la cuenta no es válida.",
        });
      }
      const deleteAccount = body.deleteAccount === true;
      const prepareOnly = body.prepareOnly === true;
      if (prepareOnly && !deleteAccount) {
        return res.status(400).json({ error: "Selecciona la eliminación de la cuenta." });
      }

      let rpcName = "unlink_team_delegate";
      const rpcParams = { p_team_id: teamId };
      if (deleteAccount) {
        const { delegateProfileId } = await authorizeTeam(req, teamId, {
          requireUser: async () => ({ user }),
          supabaseAdmin: adminClient,
        });
        if (body.delegateProfileId && body.delegateProfileId !== delegateProfileId) {
          return res.status(409).json({
            error: "La asignación del delegado cambió. Vuelve a abrir el formulario.",
          });
        }

        try {
          await protectDelegateStorage({
            adminClient,
            teamId,
            delegateId: delegateProfileId,
            prepareOnly,
          });
        } catch (error) {
          if (error?.statusCode === 409) return respondWithError(res, error);

          console.error("Delegate storage preparation failed.", {
            code: error?.code || null,
            requestId: res.requestId || null,
          });
          return res.status(502).json({
            error: "No se pudieron proteger las imágenes del delegado. Intenta nuevamente.",
          });
        }

        if (prepareOnly) return res.status(200).json({ success: true });
        rpcName = "unlink_prepared_team_delegate";
        rpcParams.p_delegate_id = delegateProfileId;
      }

      const { data, error } = await client.rpc(rpcName, rpcParams);

      if (error) throw error;
      if (!data?.success) {
        return res.status(400).json({
          error: data?.message || "No se pudo desvincular al delegado.",
        });
      }

      const baseResponse = {
        success: true,
        teamId,
        delegateProfileId: data?.delegate_profile_id || null,
        remainingAssignments: Number(data?.remaining_assignments || 0),
        accountDeleted: false,
        accountSuspended: false,
      };

      if (!deleteAccount) {
        return res.status(200).json({
          ...baseResponse,
          message: "Delegado desvinculado y cuenta conservada.",
        });
      }

      if (!baseResponse.delegateProfileId) {
        return res.status(500).json({
          teamUnlinked: true,
          error:
            "El equipo quedó desvinculado, pero no se pudo identificar la cuenta para eliminarla.",
        });
      }

      if (
        !Number.isSafeInteger(data.remaining_assignments) ||
        data.remaining_assignments < 0
      ) {
        return res.status(500).json({
          teamUnlinked: true,
          error:
            "El equipo quedó desvinculado, pero no se pudo confirmar si la cuenta tiene otros equipos.",
        });
      }

      if (baseResponse.remainingAssignments > 0) {
        return res.status(409).json({
          teamUnlinked: true,
          accountDeleted: false,
          remainingAssignments: baseResponse.remainingAssignments,
          error:
            "El equipo quedó desvinculado, pero la cuenta sigue vinculada a otros equipos y no se pudo eliminar.",
        });
      }

      try {
        const { error: deleteError } = await adminClient.auth.admin.deleteUser(
          baseResponse.delegateProfileId,
          false,
        );
        if (deleteError && deleteError.code !== "user_not_found") {
          throw deleteError;
        }
      } catch (deleteError) {
        console.error("Delegate account deletion failed.", {
          code: deleteError?.code || null,
          name: deleteError?.name || "Error",
          requestId: res.requestId || null,
        });

        let accountSuspended = false;
        try {
          const { data: profile, error: suspensionError } = await adminClient
            .from("profiles")
            .update({
              is_suspended: true,
              suspended_at: new Date().toISOString(),
              suspended_by: user.id,
              suspension_reason: "Cuenta removida por el manager de la liga.",
            })
            .eq("id", baseResponse.delegateProfileId)
            .eq("role", "delegate")
            .select("id")
            .maybeSingle();
          if (suspensionError) throw suspensionError;
          accountSuspended = Boolean(profile?.id);
        } catch (suspensionError) {
          console.error("Delegate account suspension failed.", {
            code: suspensionError?.code || null,
            name: suspensionError?.name || "Error",
            requestId: res.requestId || null,
          });
        }

        return res.status(502).json({
          teamUnlinked: true,
          accountDeleted: false,
          accountSuspended,
          error:
            "El equipo quedó desvinculado, pero no se pudo eliminar la cuenta del delegado. Se requiere revisión administrativa.",
        });
      }

      return res.status(200).json({
        ...baseResponse,
        accountDeleted: true,
        message: "Delegado desvinculado y cuenta eliminada.",
      });
    } catch (error) {
      return respondWithError(res, error);
    }
  };
};

export default createHandler;
