import mongoose, { Schema, Document, Model } from "mongoose";

export interface IVerifiedTextDocument extends Document {
	commentId: mongoose.Types.ObjectId;
	text: string;
	editedAt: Date;
}

// The text a comment had when an edit removed its verification seal, kept until
// a moderator checks the comment. Its own collection on purpose: no read of
// comments (pages, feeds, search, backups) can carry it.
const VerifiedTextSchema = new Schema<IVerifiedTextDocument>({
	commentId: { type: Schema.Types.ObjectId, ref: "Comment", required: true },
	text: { type: String, required: true },
	editedAt: { type: Date, required: true },
});

VerifiedTextSchema.index({ commentId: 1 }, { unique: true });

export const VerifiedTextModel: Model<IVerifiedTextDocument> =
	mongoose.models.VerifiedText ||
	mongoose.model<IVerifiedTextDocument>("VerifiedText", VerifiedTextSchema);
