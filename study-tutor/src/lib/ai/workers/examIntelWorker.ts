import path from 'node:path';
import { getBooksPath } from '../../db';
import { createReferenceShelf } from '../referenceShelf';
import type { AgentExecutionParams, DomainAgentPlugin, WorkerResult } from '../core/types';

const search = createReferenceShelf(path.dirname(getBooksPath()));

export class ExamIntelWorker implements DomainAgentPlugin {
  readonly key = 'exam_intel';
  readonly name = 'Exam Study Guide';
  readonly description = 'Returns matching bundled syllabus excerpts, not live official notifications.';
  readonly domainCategory = 'EXAM_INTEL';

  async execute({instruction}: AgentExecutionParams): Promise<WorkerResult> {
    const matches = (await search(instruction)).filter(doc => doc.path.startsWith('syllabus_db/'));
    return {
      success: matches.length > 0, workerId:this.key, data:{references:matches},
      sources:matches.map(({title,subject,path}) => ({title,subject,path}))
    };
  }
}
