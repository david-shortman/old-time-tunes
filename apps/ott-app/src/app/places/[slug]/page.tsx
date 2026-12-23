import { pageFor } from '../../directory/page-for';
import { slugsOf } from '../../lib/built';

const { Page, generateMetadata } = pageFor('place');

export const dynamicParams = false;
export const generateStaticParams = () => slugsOf('place');
export { generateMetadata };
export default Page;
