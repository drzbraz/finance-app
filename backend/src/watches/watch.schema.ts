import type { Watch } from '@finance/shared';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false })
class WatchTargetRecord {
  @Prop({ type: String, enum: ['category', 'tag', 'text'] }) kind!: Watch['target']['kind'];
  @Prop({ type: String }) value!: string;
}

@Schema({ _id: false })
class WatchConditionRecord {
  @Prop({ type: String, enum: ['over', 'aboveUsual', 'anyCharge'] }) kind!: Watch['condition']['kind'];
  @Prop({ type: Number }) amount?: number;
  @Prop({ type: Number }) ratio?: number;
}

@Schema({ collection: 'watches', versionKey: false })
export class WatchRecord {
  @Prop({ type: String }) _id!: string;
  @Prop({ type: String }) name!: string;
  @Prop({ type: SchemaFactory.createForClass(WatchTargetRecord) }) target!: Watch['target'];
  @Prop({ type: String, enum: ['week', 'month', 'year'] }) period!: Watch['period'];
  @Prop({ type: SchemaFactory.createForClass(WatchConditionRecord) }) condition!: Watch['condition'];
  @Prop({ type: Boolean }) active!: boolean;
  @Prop({ type: String }) createdAt!: string;
}

export const WatchSchema = SchemaFactory.createForClass(WatchRecord);
