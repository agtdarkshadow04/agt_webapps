import { Chip } from '@agt/core/ui/Chip';
import { TagIcon } from '@agt/core/ui/Icons';
import type { Tag } from '../lib/tags';

export const TagChip = ({ tag }: { tag: Tag }) => <Chip color={tag.color} icon={<TagIcon />}>{tag.name}</Chip>;
