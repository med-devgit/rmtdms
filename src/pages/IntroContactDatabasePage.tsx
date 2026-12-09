import React from 'react';
import { PrismContactDatabasePage } from './PrismContactDatabasePage';

export const IntroContactDatabasePage: React.FC = () => (
  <PrismContactDatabasePage
    basePath="/intro/contact-database"
    storageKey="dms_intro_contact_batches_v1"
    useRemoteStorage={false}
    workspaceLabel="INTRO workspace"
    enableMoodleSync={false}
    hiddenColumnsStorageKey="dms_intro_hidden_columns_v1"
  />
);
