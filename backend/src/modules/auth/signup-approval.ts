import { env } from '../../config/env';
import { AppError, Conflict, NotFound } from '../../common/errors';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import { escapeHtml } from '../../common/utils/template';
import { notify } from '../notifications/notifications.service';
import { UserModel } from '../users/user.model';
import type { AuthContext } from '../../types/express';

/*
 * New signups wait until the platform owner (the .env admin or a super admin) accepts them.
 * People invited by an admin, and accounts made before this existed, are not affected.
 */

const owners = () => UserModel.find({ status: 'active', $or: [{ platformOwner: true }, { role: 'super_admin' }] }).select('organizationId').lean();

/** Without anyone who could accept it, a signup would wait forever: then it starts working at once, as before. */
export const signupNeedsApproval = async () => env.SIGNUP_APPROVAL && (await owners()).length > 0;

export const tellOwnersAboutSignup = async (user: { _id: unknown; fullName: string; email: string }, organization: string) => {
  for (const o of await owners()) {
    await notify({
      organizationId: String(o.organizationId), userIds: [String(o._id)], category: 'approvals', dedupeKey: `signup-${user._id}`,
      title: `New signup waiting: ${user.fullName}`, body: `${user.fullName} (${user.email}) signed up for "${organization}" and is waiting for you to accept.`, link: '/team?tab=requests',
    });
  }
};

/** Why an account that is not active cannot sign in: a code for the app, a reason for the log and words for the person. */
export const signInBlock = (status: string) => (
  status === 'pending' ? { code: 'PENDING', reason: 'waiting for approval', message: 'Your account is waiting for an administrator to accept it. We will email you when it is ready.' }
    : status === 'rejected' ? { code: 'REJECTED', reason: 'signup not accepted', message: 'Your signup was not accepted. Contact the administrator if you think this is a mistake.' }
      : { code: 'DISABLED', reason: 'account disabled', message: 'This account has been disabled' });
export const blockedError = (status: string) => { const b = signInBlock(status); return new AppError(403, `ACCOUNT_${b.code}`, b.message); };

/** Changes the status only if nobody decided first, so two admins cannot both decide. */
const decide = async (actor: AuthContext, id: string, from: ('pending' | 'rejected')[], set: Record<string, unknown>) => {
  const user = await UserModel.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: { ...set, decidedAt: new Date(), decidedByEmail: actor.email } }, { returnDocument: 'after' }).lean();
  if (user) return user;
  if (!(await UserModel.exists({ _id: id }))) throw NotFound('Signup');
  throw Conflict('Someone already decided on this signup. Refresh the list.');
};

/** Lets the person in and emails them. A rejected signup can still be accepted later. */
export const acceptSignup = async (actor: AuthContext, id: string) => {
  const user = await decide(actor, id, ['pending', 'rejected'], { status: 'active', rejectReason: '' });
  const link = `${env.APP_URL}/login`;
  const mail = await sendSystemEmail(user.email, 'Your account is ready', `<p>Hi ${escapeHtml(user.fullName)},</p><p>Your account was accepted. You can sign in now: <a href="${link}">${link}</a></p>`, `Hi ${user.fullName},\n\nYour account was accepted. You can sign in now: ${link}`);
  return { orgId: String(user.organizationId), email: user.email, emailDelivered: mail.delivered };
};

export const rejectSignup = async (actor: AuthContext, id: string, reason = '') => {
  const user = await decide(actor, id, ['pending'], { status: 'rejected', rejectReason: reason });
  const mail = await sendSystemEmail(user.email, 'Your signup was not accepted', `<p>Hi ${escapeHtml(user.fullName)},</p><p>Your signup was not accepted.${reason ? ` Reason: ${escapeHtml(reason)}` : ''}</p>`, `Hi ${user.fullName},\n\nYour signup was not accepted.${reason ? ` Reason: ${reason}` : ''}`);
  return { orgId: String(user.organizationId), email: user.email, emailDelivered: mail.delivered };
};
